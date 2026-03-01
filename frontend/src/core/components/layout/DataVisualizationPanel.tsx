import React, { useState, useEffect } from 'react';
import {
  Box,
  Paper,
  Typography,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  SelectChangeEvent,
  CircularProgress,
  Button,
  IconButton
} from '@mui/material';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceArea
} from 'recharts';
import { Measurement } from '@app-types/measurement'; // Import Measurement type
import { 
  IntensityProfileResponse, 
  IntensityDataPoint,
  ContourProfileResponse,  // Added
  ContourDataPoint       // Added
} from '@app-types/plot'; // Import plot types
import { fetchIntensityProfile, fetchContourProfile } from '@services/api'; // Import API call functions
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import Snackbar from '@mui/material/Snackbar';
import Alert from '@mui/material/Alert';
import { useAppSelector } from '@core/hooks/redux'; // Corrected import path
import { RootState } from '@core/store'; // Assuming RootState is exported from here

interface DataVisualizationPanelProps {
  selectedMeasurement: Measurement | null;
  selectionStatus: "none" | "single" | "multiple";
}

// Define available plot types for each measurement type
const availablePlots: Record<string, Array<{ value: string; label: string }>> = {
  distance: [
    { value: 'grayscaleIntensity', label: 'Grayscale Intensity Profile' },
    { value: 'gradientProfile', label: 'Gradient Profile (1st Derivative)' },
  ],
  line: [
    { value: 'grayscaleIntensity', label: 'Grayscale Intensity Profile' },
    { value: 'gradientProfile', label: 'Gradient Profile (1st Derivative)' },
  ], // Also allow for basic line
  path: [ // New
    { value: 'xyContour', label: 'X/Y Contour Plot' }
  ],
  polygon: [ // New
    { value: 'xyContour', label: 'X/Y Contour Plot' }
  ],
  edge_path: [ // Added for edge path measurements
    { value: 'xyContour', label: 'X/Y Contour Plot' }
  ],
  // area: [], // No plots defined for area yet
};



// Custom tooltip for (x, y) single-line display
const SingleLineTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length > 0) {
    const x = typeof label === 'number' ? label.toFixed(1) : label;
    const y = typeof payload[0].value === 'number' ? payload[0].value.toFixed(1) : payload[0].value;
    return (
      <Box sx={{ background: 'var(--mui-palette-background-paper)', border: '1px solid var(--mui-palette-divider)', p: 0.5, fontSize: 12 }}>
        ({x}, {y})
      </Box>
    );
  }
  return null;
};

const DataVisualizationPanel: React.FC<DataVisualizationPanelProps> = ({ selectedMeasurement, selectionStatus }) => {
  const [currentPlotOptions, setCurrentPlotOptions] = useState<Array<{ value: string; label: string }>>([]);
  const [selectedPlot, setSelectedPlot] = useState<string>('');
  
  const [plotData, setPlotData] = useState<IntensityProfileResponse | null>(null);
  const [contourPlotData, setContourPlotData] = useState<ContourProfileResponse | null>(null); // Added
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const fetchTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);

  const currentImage = useAppSelector((state: RootState) => state.currentImage.currentImage); // Get current image for calibration

  useEffect(() => {
    // This effect handles setting available plot types and clearing plotData if selection becomes invalid.
    if (selectionStatus === 'single' && selectedMeasurement && selectedMeasurement.measurement_type) {
      const plotsForType = availablePlots[selectedMeasurement.measurement_type.toLowerCase()] || [];
      setCurrentPlotOptions(plotsForType);
      if (plotsForType.length > 0) {
        if (!plotsForType.find(p => p.value === selectedPlot) || selectedPlot === '') {
          setSelectedPlot(plotsForType[0].value);
        }
      } else {
        setSelectedPlot('');
      }
    } else {
      setCurrentPlotOptions([]);
      setSelectedPlot('');
      setPlotData(null); 
      setContourPlotData(null); // Clear contour data
      setError(null);
    }
  }, [selectedMeasurement, selectionStatus]); 

  useEffect(() => {
    // This effect handles fetching data when a valid single measurement is selected (or changes)
    // AND if there are plots available for its type.
    const canFetchForType = 
      selectionStatus === 'single' &&
      selectedMeasurement?.id &&
      selectedMeasurement?.image_id &&
      selectedMeasurement?.measurement_type && 
      availablePlots[selectedMeasurement.measurement_type.toLowerCase()] && 
      availablePlots[selectedMeasurement.measurement_type.toLowerCase()].length > 0;

    // Clear any pending request when dependencies change
    if (fetchTimerRef.current) {
      clearTimeout(fetchTimerRef.current);
      fetchTimerRef.current = null;
    }

    if (canFetchForType) {
      // Debounce fetch to coalesce rapid successive updates
      fetchTimerRef.current = setTimeout(() => {
        setIsLoading(true);
        setError(null);
        setPlotData(null);        // Clear previous intensity data
        setContourPlotData(null); // Clear previous contour data

        const measurementType = selectedMeasurement!.measurement_type.toLowerCase();

        if (measurementType === 'path' || measurementType === 'polygon' || measurementType === 'edge_path') {
          console.log(`Fetching contour profile for measurement: ${selectedMeasurement!.id}, image: ${selectedMeasurement!.image_id}, type: ${selectedMeasurement!.measurement_type}`);
          fetchContourProfile(selectedMeasurement!.image_id, selectedMeasurement!.id)
            .then(response => {
              if (response.success && response.data) {
                setContourPlotData(response.data);
                setPlotData(null); // Ensure intensity data is cleared
              } else {
                setError(response.error || 'Failed to fetch contour profile.');
                setPlotData(null);
                setContourPlotData(null);
              }
            })
            .catch(err => {
              setError(err instanceof Error ? err.message : 'An unknown error occurred while fetching contour profile.');
              setPlotData(null);
              setContourPlotData(null);
            })
            .finally(() => {
              setIsLoading(false);
            });
        } else { // For 'distance', 'line', etc.
          console.log(`Fetching intensity profile for measurement: ${selectedMeasurement!.id}, image: ${selectedMeasurement!.image_id}, type: ${selectedMeasurement!.measurement_type}`);
          fetchIntensityProfile(selectedMeasurement!.image_id, selectedMeasurement!.id)
            .then(response => {
              if (response.success && response.data) {
                setPlotData(response.data);
                setContourPlotData(null); // Ensure contour data is cleared
              } else {
                setError(response.error || 'Failed to fetch intensity profile.');
                setPlotData(null);
                setContourPlotData(null);
              }
            })
            .catch(err => {
              setError(err instanceof Error ? err.message : 'An unknown error occurred while fetching intensity profile.');
              setPlotData(null);
              setContourPlotData(null);
            })
            .finally(() => {
              setIsLoading(false);
            });
        }
      }, 180); // 180ms debounce window
    } else {
      // If conditions to fetch are not met (e.g. wrong type, not single selection), 
      // ensure we are not in a loading state from a previous valid selection.
      // The other useEffect (dependent on [selectedMeasurement, selectionStatus]) should handle clearing plotData.
      if (isLoading) {
        setIsLoading(false);
      }
      // Also clear data if canFetchForType is false (e.g., selection removed)
      // This is already handled by the first useEffect, but being explicit here for safety might be desired by some.
      // However, to avoid potential redundant state updates, we'll rely on the first useEffect for clearing.
    }
  // This effect re-runs if selectedMeasurement object reference changes or selectionStatus changes.
  }, [selectedMeasurement, selectionStatus]); 

  // Cleanup on unmount to avoid stray timers
  useEffect(() => {
    return () => {
      if (fetchTimerRef.current) {
        clearTimeout(fetchTimerRef.current);
        fetchTimerRef.current = null;
      }
    };
  }, []);

  const derivedContourDisplayData = React.useMemo(() => {
    if (contourPlotData && contourPlotData.profile && contourPlotData.profile.length > 0) {
      let displayProfile = contourPlotData.profile.map(p => ({ ...p })); // Clone points
      let displayXUnit = contourPlotData.x_axis_unit || 'px';
      let displayYUnit = contourPlotData.y_axis_unit || 'px';

      if (currentImage && currentImage.scale_pixels && currentImage.scale_real_world_value && currentImage.scale_unit && currentImage.scale_real_world_value > 0) {
        const pixelsPerUnit = currentImage.scale_pixels / currentImage.scale_real_world_value;
        if (pixelsPerUnit > 0 && displayProfile.length > 0) {
          const firstPointXPixels = displayProfile[0].x;
          const firstPointYPixels = displayProfile[0].y;

          displayProfile = displayProfile.map(p => ({
            x: (p.x - firstPointXPixels) / pixelsPerUnit,
            y: (p.y - firstPointYPixels) / pixelsPerUnit,
          }));
          displayXUnit = currentImage.scale_unit;
          displayYUnit = currentImage.scale_unit;
        }
      }
      
      // Apply polygon closing logic to the potentially transformed profile
      if (selectedMeasurement && selectedMeasurement.measurement_type.toLowerCase() === 'polygon' && displayProfile.length > 0) {
        displayProfile = [...displayProfile, displayProfile[0]];
      }
      return { profile: displayProfile, x_axis_unit: displayXUnit, y_axis_unit: displayYUnit };
    }
    return null;
  }, [contourPlotData, currentImage, selectedMeasurement]);

  const handlePlotChange = (event: SelectChangeEvent<string>) => {
    setSelectedPlot(event.target.value as string);
  };

  // Copy plot data to CSV
  const handleCopyPlotToCSV = () => {
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let dataAvailable = false;

    if (selectedPlot === 'xyContour' && derivedContourDisplayData && derivedContourDisplayData.profile.length > 0) {
      const { profile: displayProfile, x_axis_unit: displayXUnit, y_axis_unit: displayYUnit } = derivedContourDisplayData;
      headers = [`x (${displayXUnit})`, `y (${displayYUnit})`];
      // For polygons that were closed for plotting, remove the last point for CSV export
      const exportProfile = (selectedMeasurement && selectedMeasurement.measurement_type.toLowerCase() === 'polygon' && displayProfile.length > 1 && displayProfile[0].x === displayProfile[displayProfile.length -1].x && displayProfile[0].y === displayProfile[displayProfile.length -1].y)
        ? displayProfile.slice(0, -1)
        : displayProfile;

      rows = exportProfile.map(point => [
        typeof point.x === 'number' ? point.x.toFixed(2) : point.x, // Use 2 decimal places for calibrated data
        typeof point.y === 'number' ? point.y.toFixed(2) : point.y, // Use 2 decimal places for calibrated data
      ]);
      dataAvailable = true;
    } else if (plotData) {
      let dataToCopy: IntensityDataPoint[] | undefined;
      let yAxisHeader = 'Intensity';

      if (selectedPlot === 'grayscaleIntensity' && plotData.profile) {
        dataToCopy = plotData.profile;
        yAxisHeader = plotData.y_axis_label || 'Intensity';
      } else if (selectedPlot === 'gradientProfile' && plotData.gradient_profile) {
        dataToCopy = plotData.gradient_profile;
        yAxisHeader = 'Intensity Gradient'; // Or derive from a new backend field if added
      }

      if (dataToCopy && dataToCopy.length > 0) {
        headers = [plotData.x_axis_unit || 'Distance', yAxisHeader];
        rows = dataToCopy.map(point => [
          typeof point.distance === 'number' ? point.distance.toFixed(1) : point.distance,
          typeof point.intensity === 'number' ? point.intensity.toFixed(1) : point.intensity,
        ]);
        dataAvailable = true;
      }
    }

    if (!dataAvailable || rows.length === 0) return;

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    navigator.clipboard.writeText(csvContent).then(() => {
      setCopySuccess(true);
    });
  };

  let graphAreaContent;

  if (isLoading) {
    graphAreaContent = <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}><CircularProgress size={30} /></Box>;
  } else if (error) {
    graphAreaContent = <Typography variant="caption" color="error" sx={{ textAlign: 'center', p: 2 }}>Error: {error}</Typography>;
  } else if (selectionStatus === "multiple") {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>Multiple measurements selected. Plotting not supported.</Typography>;
  } else if (selectionStatus === "none") {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>No measurement selected.</Typography>;
  } else if (selectionStatus === "single" && !selectedMeasurement) {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>Selected measurement data is not available. Try re-selecting.</Typography>;
  } else if (!selectedMeasurement) {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>No measurement data.</Typography>; // Simplified
  } else if (currentPlotOptions.length === 0) {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>No plot types available for this measurement ({selectedMeasurement.measurement_type}).</Typography>;
  } else if (!selectedPlot) {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>Select a plot type.</Typography>;
  } else if (selectedPlot === 'xyContour' && derivedContourDisplayData && derivedContourDisplayData.profile && derivedContourDisplayData.profile.length > 0) {
    // X/Y Contour Plot
    const { profile: displayProfile, x_axis_unit: displayXUnit, y_axis_unit: displayYUnit } = derivedContourDisplayData;
    
    let xTicksContour: number[] = [];
    let yTicksContour: number[] = [];
    let domainX: [number | string, number | string] = ['auto', 'auto'];
    let domainY: [number | string, number | string] = ['auto', 'auto'];


    if (displayProfile.length > 0) {
        const xVals = displayProfile.map(d => d.x);
        const yVals = displayProfile.map(d => d.y);
        const xMin = Math.min(...xVals);
        const xMax = Math.max(...xVals);
        const yMin = Math.min(...yVals);
        const yMax = Math.max(...yVals);

        const xRange = xMax - xMin;
        const yRange = yMax - yMin;
        
        // Ensure padding is a positive number, default to a small value if range is 0 or very small
        const xPadding = xRange * 0.05 || (displayProfile.length === 1 || xRange === 0 ? 0.5 : 0.1);
        const yPadding = yRange * 0.05 || (displayProfile.length === 1 || yRange === 0 ? 0.5 : 0.1);


        domainX = [xMin - xPadding, xMax + xPadding];
        domainY = [yMin - yPadding, yMax + yPadding];

        // Tick calculation based on new domain
        if (domainX[1] > domainX[0]) {
          const xStep = (Number(domainX[1]) - Number(domainX[0])) / 4;
          xTicksContour = [0, 1, 2, 3, 4].map(i => parseFloat((Number(domainX[0]) + i * xStep).toFixed(2)));
        } else {
          xTicksContour = [parseFloat(Number(domainX[0]).toFixed(2))];
        }
        if (domainY[1] > domainY[0]) {
          const yStep = (Number(domainY[1]) - Number(domainY[0])) / 4;
          yTicksContour = [0, 1, 2, 3, 4].map(i => parseFloat((Number(domainY[0]) + i * yStep).toFixed(2)));
        } else {
          yTicksContour = [parseFloat(Number(domainY[0]).toFixed(2))];
        }
    }
    
    // No need for processedProfile here, derivedContourDisplayData.profile already has closed polygon if needed for plot
    graphAreaContent = (
      <ResponsiveContainer width="100%" height={300}>
        <LineChart
          data={displayProfile} 
          margin={{ top: 20, right: 30, left: 20, bottom: 25 }} 
        >
          <CartesianGrid strokeDasharray="4 4" stroke="#bbb" strokeWidth={1} />
          <XAxis 
            dataKey="x" 
            type="number"
            stroke="#888"
            strokeWidth={2}
            tick={{ fontSize: 10 }}
            ticks={xTicksContour}
            tickFormatter={(v) => typeof v === 'number' ? v.toFixed(2) : v.toString()} // Use 2 decimal places
            label={{ value: `X (${displayXUnit})`, position: 'insideBottom', dy: 15, fontSize: 11, fill: "var(--mui-palette-text-secondary)" }}
            domain={domainX} 
            allowDataOverflow={false} 
            axisLine={{ strokeDasharray: '0', stroke: '#888', strokeWidth: 2 }}
          />
          <YAxis 
            dataKey="y" 
            type="number"
            stroke="#888"
            strokeWidth={2}
            tick={{ fontSize: 10 }}
            ticks={yTicksContour}
            tickFormatter={(v) => typeof v === 'number' ? v.toFixed(2) : v.toString()} // Use 2 decimal places
            label={{ value: `Y (${displayYUnit})`, angle: -90, position: 'insideLeft', dx: -5, fontSize: 11, fill: "var(--mui-palette-text-secondary)" }}
            domain={domainY} 
            axisLine={{ strokeDasharray: '0', stroke: '#888', strokeWidth: 2 }}
            allowDataOverflow={false} 
            reversed={true} 
          />
          <Tooltip 
            content={SingleLineTooltip}
          />
          <Line 
            type="linear" // Changed from "monotone" to "linear" for straight lines
            dataKey="y" // Y-values for the line
            stroke={"#82ca9d"} // A different color for contour plot
            strokeWidth={2}
            dot={false} // Hide dots by default
            activeDot={{ r: 6 }} // Make active dot slightly larger
            name="Contour"
            isAnimationActive={true}
            animationDuration={300}
          />
        </LineChart>
      </ResponsiveContainer>
    );

  } else if (plotData && ( // Existing Intensity/Gradient plot logic
      (selectedPlot === 'grayscaleIntensity' && plotData.profile && plotData.profile.length > 0) ||
      (selectedPlot === 'gradientProfile' && plotData.gradient_profile && plotData.gradient_profile.length > 0)
    )) {
    // Debug: log the plot data
    // console.log('Intensity/Gradient plot data:', plotData); // Removed this line

    const currentProfileData = selectedPlot === 'gradientProfile' ? plotData.gradient_profile : plotData.profile;
    const yAxisDynamicLabel = selectedPlot === 'gradientProfile' ? 'Intensity Gradient' : (plotData.y_axis_label || 'Grayscale Intensity');

    // Calculate 5 evenly spaced ticks for X and Y axes based on currentProfileData
    let xTicks: number[] = [];
    let yTicks: number[] = [];

    if (currentProfileData && currentProfileData.length > 0) {
        const xVals = currentProfileData.map((d: any) => d.distance);
        const yVals = currentProfileData.map((d: any) => d.intensity);
        const xMin = Math.min(...xVals);
        const xMax = Math.max(...xVals);
        const yMin = Math.min(...yVals);
        const yMax = Math.max(...yVals);
        if (xMax > xMin) {
          const xStep = (xMax - xMin) / 4;
          xTicks = [0, 1, 2, 3, 4].map(i => Math.round(xMin + i * xStep));
        } else {
          xTicks = [xMin];
        }
        if (yMax > yMin) {
          const yStep = (yMax - yMin) / 4;
          yTicks = [0, 1, 2, 3, 4].map(i => Math.round(yMin + i * yStep));
        } else {
          yTicks = [yMin];
        }
    }

    // Actual chart rendering with fetched data
    graphAreaContent = (
      <ResponsiveContainer width="100%" height={300}>
        <LineChart
          data={currentProfileData} // Use dynamically selected profile data
          margin={{ top: 5, right: 20, left: -25, bottom: 25 }} // Adjusted bottom for X-axis label
        >
          <CartesianGrid strokeDasharray="4 4" stroke="#bbb" strokeWidth={1} />
          <XAxis 
            dataKey="distance" 
            type="number"
            stroke="#888"
            strokeWidth={2}
            tick={{ fontSize: 10 }}
            ticks={xTicks}
            tickFormatter={(v) => Math.round(v).toString()}
            label={{ value: `Distance (${plotData?.x_axis_unit || 'px'})`, position: 'insideBottom', dy: 15, fontSize: 11, fill: "var(--mui-palette-text-secondary)" }}
            domain={['dataMin', 'dataMax']}
            axisLine={{ strokeDasharray: '0', stroke: '#888', strokeWidth: 2 }}
          />
          <YAxis 
            stroke="#888"
            strokeWidth={2}
            tick={{ fontSize: 10 }}
            ticks={yTicks}
            tickFormatter={(v) => Math.round(v).toString()}
            label={{ value: yAxisDynamicLabel, angle: -90, position: 'insideLeft', dx: -5, fontSize: 11, fill: "var(--mui-palette-text-secondary)" }}
            domain={['auto', 'auto']}
            axisLine={{ strokeDasharray: '0', stroke: '#888', strokeWidth: 2 }}
          />
          {/* Add ReferenceAreas for before and after the measurement segment */}
          {plotData && plotData.profile && plotData.profile.length > 0 && typeof plotData.original_start_x === 'number' && (
            <ReferenceArea
              x1={Math.min(...plotData.profile.map(p => p.distance))}
              x2={plotData.original_start_x}
              stroke={undefined}
              fill="rgba(128,128,128,0.25)" // neutral gray, less transparent
            />
          )}
          {plotData && plotData.profile && plotData.profile.length > 0 && typeof plotData.original_end_x === 'number' && (
            <ReferenceArea
              x1={plotData.original_end_x}
              x2={Math.max(...plotData.profile.map(p => p.distance))}
              stroke={undefined}
              fill="rgba(128,128,128,0.25)" // neutral gray, less transparent
            />
          )}
          <Tooltip 
            content={SingleLineTooltip}
          />
          <Line 
            connectNulls={true}
            isAnimationActive={true}
            animationDuration={300}
            dataKey="intensity" 
            stroke={"#1976d2"} // Use a visible blue color for the line
            strokeWidth={2}
            dot={false} // Always hide dots
            activeDot={{ r: 5 }}
            name={yAxisDynamicLabel} // Dynamic name for the line legend/tooltip
          />
        </LineChart>
      </ResponsiveContainer>
    );
  } else if (selectedPlot === 'grayscaleIntensity') {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>No intensity data to display for this measurement.</Typography>;
  } else if (selectedPlot === 'gradientProfile') {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>No gradient data to display for this measurement.</Typography>;
  } else if (selectedPlot === 'xyContour') {
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>No X/Y contour data to display for this measurement.</Typography>;
  } else {
    // Fallback for other selected plots if any, or if data isn't as expected
    graphAreaContent = <Typography variant="caption" color="textSecondary" sx={{ textAlign: 'center', p: 2 }}>Plot data will appear here.</Typography>;
  }

  return (
    <Paper elevation={0} sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 0, boxSizing: 'border-box' }}>
      {/* Custom Header is GONE from here. It is rendered by ImageEditorPage.tsx */}
      
      {/* Controls section (Select and Button) */}
      <Box sx={{ p:1, minWidth: 120, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 1, borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={{ flex: 1 }}>
          <FormControl 
            fullWidth 
            size="small" 
            disabled={isLoading || selectionStatus !== 'single' || !selectedMeasurement || currentPlotOptions.length === 0}
          >
            <InputLabel id="plot-select-label">Plot Type</InputLabel>
            <Select
              labelId="plot-select-label"
              id="plot-select"
              value={selectedPlot}
              label="Plot Type"
              onChange={handlePlotChange}
              MenuProps={{ PaperProps: { sx: { maxHeight: 200 } } }}
            >
              {currentPlotOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
              {currentPlotOptions.length === 0 && selectionStatus === 'single' && selectedMeasurement && (
                <MenuItem value="" disabled>
                  No plots for {selectedMeasurement.measurement_type}
                </MenuItem>
              )}
              {(selectionStatus === 'none' || selectionStatus === 'multiple') && (
                <MenuItem value="" disabled>
                  {selectionStatus === 'none' ? 'No measurement selected' : 'Multiple selected'}
                </MenuItem>
              )}
            </Select>
          </FormControl>
        </Box>
        <Button
          size="small"
          variant="outlined"
          startIcon={<ContentCopyIcon />}
          onClick={handleCopyPlotToCSV}
          disabled={
            selectedPlot === 'xyContour' ? 
              (!derivedContourDisplayData?.profile || derivedContourDisplayData.profile.length === 0) :
            selectedPlot === 'grayscaleIntensity' ? 
              (!plotData?.profile || plotData.profile.length === 0) :
            selectedPlot === 'gradientProfile' ? 
              (!plotData?.gradient_profile || plotData.gradient_profile.length === 0) :
            true
          }
          sx={{
            fontSize: '0.75rem',
            color: 'primary.light',
            borderColor: 'primary.light',
            minWidth: 0,
            px: 1.5,
            '&:hover': {
              borderColor: 'primary.main',
              backgroundColor: 'rgba(144, 202, 249, 0.08)'
            }
          }}
        >
          Copy to CSV
        </Button>
      </Box>

      {/* Graph Area */}
      <Box sx={{ flexGrow: 1, p:0.5, position: 'relative' }}> 
        {graphAreaContent}
      </Box>
       <Snackbar open={copySuccess} autoHideDuration={2000} onClose={() => setCopySuccess(false)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
          <Alert severity="success" sx={{ width: '100%' }}>
            Plot data copied to clipboard!
          </Alert>
        </Snackbar>
    </Paper>
  );
};

export default React.memo(DataVisualizationPanel); 

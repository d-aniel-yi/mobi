import React, { useState } from 'react';
import { Box, Typography, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, IconButton, Tooltip, Button, Snackbar, Alert, List, ListItem, ListItemText, ListSubheader } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { useAppSelector, useAppDispatch } from '@core/hooks/redux';
import { deleteMeasurementById } from '@core/store/slices/currentImageSlice';
import { recalculateMeasurementValue } from '@core/utils/measurementUtils';
import { generateCsvString, copyToClipboard } from '@core/utils/csvUtils';
import FolderMeasurementsTable from '@core/components/measurements/FolderMeasurementsTable';
import { getDisplayLabel } from '@core/utils/labelUtils';

const MeasurementsTabContent: React.FC = () => {
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  
  // Update selectors to use the appropriate slices
  const {
    currentImage,
    measurements,
    calibration
  } = useAppSelector(state => state.currentImage);
  
  const { isFolderSelected } = useAppSelector(state => state.imageList);
  
  const dispatch = useAppDispatch();

  // Filter measurements for current image (only needed if not folder selected)
  const currentMeasurements = !isFolderSelected && currentImage ? measurements.filter(m => m.image_id === currentImage.id) : [];

  // --- Single Image Handlers ---
  const handleMeasurementClick = (measurementId: string) => {
    if (selectedMeasurementId === measurementId) {
      setSelectedMeasurementId(null);
    } else {
      setSelectedMeasurementId(measurementId);
    }
  };
  
  const handleDeleteMeasurement = (e: React.MouseEvent, measurementId: string) => {
    e.stopPropagation(); // Prevent row click event
    if (!currentImage) return;
    dispatch(deleteMeasurementById({
      imageId: currentImage.id,
      measurementId
    }));
    if (selectedMeasurementId === measurementId) {
      setSelectedMeasurementId(null);
    }
  };
  
  const copyMeasurementsToClipboard = () => {
    if (currentMeasurements.length === 0) return;

    // Define headers
    const headers = ['Measurement', 'Type', 'Value', 'Unit'];

    // Prepare data rows in string[][] format
    const dataRowsForCsv = currentMeasurements.map(m => {
      const {
        value,
        unit
      } = recalculateMeasurementValue({
        points: m.points,
        measurement_type: m.measurement_type,
        value: m.value,
        unit: m.unit
      }, calibration);
      return [m.label || 'Unnamed', m.measurement_type.charAt(0).toUpperCase() + m.measurement_type.slice(1), value !== null ? value.toFixed(2) : 'N/A', unit];
    });

    // Generate the CSV string using the utility
    const csvContent = generateCsvString(headers, dataRowsForCsv);

    // Copy to clipboard using the utility
    copyToClipboard(csvContent).then(() => {
      setCopySuccess(true);
    }).catch(err => {
      console.error('Failed to copy measurements to clipboard:', err);
    });
  };
  // --- End Single Image Handlers ---

  return <Box sx={{
    height: '100%',
    display: 'flex',
    flexDirection: 'column'
  }}>
      {/* Tools bar - Only show copy button for single image view for now */}
      {!isFolderSelected && <Box sx={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      py: 0.5,
      px: 2,
      borderBottom: 1,
      borderColor: 'divider',
      bgcolor: 'background.paper'
    }}>
            <Typography variant="subtitle2">
              {currentMeasurements.length} Measurement{currentMeasurements.length !== 1 ? 's' : ''}
            </Typography>
            
            <Button size="small" variant="outlined" startIcon={<ContentCopyIcon />} onClick={copyMeasurementsToClipboard} disabled={currentMeasurements.length === 0} sx={{
        fontSize: '0.75rem',
        color: 'primary.light',
        borderColor: 'primary.light',
        '&:hover': {
          borderColor: 'primary.main',
          backgroundColor: 'rgba(144, 202, 249, 0.08)'
        }
      }}>
              Copy to CSV
            </Button>
          </Box>}
      
      {/* --- Conditional Rendering: Folder Table or Single Image Table --- */}
      {isFolderSelected ? <FolderMeasurementsTable /> : (/* Existing Single Image Table Logic */
    <Box sx={{
      flexGrow: 1,
      overflow: 'auto'
    }}>
          {currentMeasurements.length > 0 ? <TableContainer>
              <Table size="small" stickyHeader sx={{
          width: '100%',
          '& .MuiTableCell-root': {
            whiteSpace: 'nowrap',
            px: 2,
            py: 0.5,
            fontSize: '0.8rem'
          },
          '& .MuiTableRow-root': {
            height: '32px'
          },
          '& .MuiTableHead-root .MuiTableCell-root': {
            fontWeight: 'bold',
            backgroundColor: 'background.paper',
            py: 0.75
          }
        }}>
                <TableHead>
                  <TableRow>
                    <TableCell width="auto">Measurement</TableCell>
                    <TableCell width="auto">Type</TableCell>
                    <TableCell width="auto">Value</TableCell>
                    <TableCell width="auto">Unit</TableCell>
                    <TableCell width="auto" align="center">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {currentMeasurements.map(measurement => {
              // Convert measurement value based on current calibration
              const {
                value: displayValue,
                unit: displayUnit
              } = recalculateMeasurementValue({
                points: measurement.points,
                measurement_type: measurement.measurement_type,
                value: measurement.value,
                unit: measurement.unit
              }, calibration);
              return <TableRow key={measurement.id} hover selected={selectedMeasurementId === measurement.id} onClick={() => handleMeasurementClick(measurement.id)} sx={{
                '&:hover': {
                  backgroundColor: 'rgba(0, 0, 0, 0.04)',
                  cursor: 'pointer'
                },
                '&.Mui-selected': {
                  backgroundColor: 'rgba(25, 118, 210, 0.08)',
                  '&:hover': {
                    backgroundColor: 'rgba(25, 118, 210, 0.12)'
                  }
                }
              }}>
                        <TableCell>{getDisplayLabel(measurement) || 'Unnamed'}</TableCell>
                        <TableCell>
                          {measurement.measurement_type.charAt(0).toUpperCase() + measurement.measurement_type.slice(1)}
                        </TableCell>
                        <TableCell>{displayValue !== null ? displayValue.toFixed(2) : '--'}</TableCell>
                        <TableCell>{displayUnit}</TableCell>
                        <TableCell align="center">
                          <Tooltip title="Delete">
                            <IconButton size="small" onClick={e => handleDeleteMeasurement(e, measurement.id)} sx={{
                      color: 'error.light',
                      padding: '2px',
                      '&:hover': {
                        backgroundColor: 'rgba(244, 67, 54, 0.08)'
                      }
                    }}>
                              <DeleteIcon fontSize="small" sx={{
                        fontSize: '1rem'
                      }} />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>;
            })}
                </TableBody>
              </Table>
            </TableContainer> : <Box sx={{
        p: 2,
        textAlign: 'center',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}>
              <Typography variant="body2" color="text.secondary" sx={{
          opacity: 0.7
        }}>
                No measurements for this image
              </Typography>
            </Box>}
        </Box>)}
      {/* --- End Conditional Rendering --- */}
      
      {/* Success notification (Only shown for single image copy)*/}
      {!isFolderSelected && <Snackbar open={copySuccess} autoHideDuration={3000} onClose={() => setCopySuccess(false)} anchorOrigin={{
      vertical: 'bottom',
      horizontal: 'center'
    }}>
            <Alert severity="success" sx={{
        width: '100%'
      }}>
              Measurement data copied to clipboard!
            </Alert>
          </Snackbar>}
    </Box>;
};
export default MeasurementsTabContent;
import React from 'react';
import {
    Box,
    Typography,
    FormControlLabel,
    Switch,
    Slider
} from '@mui/material';
import { useToolContext } from '@core/components/layout/Layout';
import SnappingToggle from '@core/components/settings/shared/SnappingToggle';

const DistanceEdgeSnapRadiusControl: React.FC = () => {
    const { distanceEdgeSnapRadius, setDistanceEdgeSnapRadius } = useToolContext();
    const handleRadiusChange = (event: Event, value: number | number[]) => {
        const numValue = Array.isArray(value) ? value[0] : value;
        setDistanceEdgeSnapRadius(numValue);
    };

    return (
        <Box sx={{ mt: 1.5, mx: 1 }}>
            <Typography variant="body2" sx={{ mb: 0.5, fontSize: '0.8rem' }}>
                Search Radius: {distanceEdgeSnapRadius}px
            </Typography>
            <Slider
                value={distanceEdgeSnapRadius}
                onChange={handleRadiusChange}
                min={5}
                max={100}
                step={1}
                sx={{
                    width: '140px',
                    '& .MuiSlider-thumb': { width: 14, height: 14 },
                    '& .MuiSlider-track': { height: 3 },
                    '& .MuiSlider-rail': { height: 3 }
                }}
                marks={[{ value: 5, label: '5' }, { value: 50, label: '50' }, { value: 100, label: '100' }]}
                valueLabelDisplay="auto"
            />
        </Box>
    );
};

const EdgeStrengthThresholdControl: React.FC = () => {
    const { edgeStrengthThreshold, setEdgeStrengthThreshold } = useToolContext();
    const handleThresholdChange = (event: Event, value: number | number[]) => {
        const numValue = Array.isArray(value) ? value[0] : value;
        setEdgeStrengthThreshold(numValue);
    };

    return (
        <Box sx={{ mt: 1.5, mx: 1 }}>
            <Typography variant="body2" sx={{ mb: 0.5, fontSize: '0.8rem' }}>
                Edge Threshold: {edgeStrengthThreshold.toFixed(2)}
            </Typography>
            <Slider
                value={edgeStrengthThreshold}
                onChange={handleThresholdChange}
                min={0}
                max={0.2}
                step={0.01}
                sx={{
                    width: '140px',
                    '& .MuiSlider-thumb': { width: 14, height: 14 },
                    '& .MuiSlider-track': { height: 3 },
                    '& .MuiSlider-rail': { height: 3 }
                }}
                marks={[{ value: 0, label: '0' }, { value: 0.1, label: '0.1' }, { value: 0.2, label: '0.2' }]}
                valueLabelDisplay="auto"
                valueLabelFormat={(value) => value.toFixed(2)}
            />
        </Box>
    );
};


const DistanceToolSettings: React.FC = () => {
    const { isDistanceEdgeSnapEnabled, toggleDistanceEdgeSnap } = useToolContext();

    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Distance Tool Settings
            </Typography>
            <SnappingToggle />
            <FormControlLabel
                control={<Switch checked={isDistanceEdgeSnapEnabled} onChange={toggleDistanceEdgeSnap} />}
                label="Edge Snap"
            />
            {isDistanceEdgeSnapEnabled && (
                <>
                    <DistanceEdgeSnapRadiusControl />
                    <EdgeStrengthThresholdControl />
                </>
            )}
        </Box>
    );
};

export default DistanceToolSettings;
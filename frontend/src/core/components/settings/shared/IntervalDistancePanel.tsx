import React, { useState } from 'react';
import {
    Box,
    Typography,
    Grid,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    Button,
    Alert,
    Divider,
    SelectChangeEvent
} from '@mui/material';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { useMeasurementSelectionContext } from '@core/components/layout/Layout';
import { createNewMeasurement } from '@core/store/slices/currentImageSlice';
import { MeasurementCreate } from '@app-types/measurement';

const COMPATIBLE_MEASUREMENT_TYPES = ['path', 'distance', 'edge_path'];

const IntervalDistancePanel: React.FC = () => {
    const dispatch = useAppDispatch();
    const { selectedMeasurementIds } = useMeasurementSelectionContext();
    const { measurements: allMeasurements, currentImage, calibration } = useAppSelector((state) => state.currentImage);
    
    const [direction, setDirection] = useState<'horizontal' | 'vertical'>('horizontal');
    const [intervalValue, setIntervalValue] = useState<string>('10');
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const measurementsToProcess = allMeasurements.filter(m =>
        selectedMeasurementIds.includes(m.id) &&
        COMPATIBLE_MEASUREMENT_TYPES.includes(m.measurement_type)
    );

    const measurementNames = measurementsToProcess.map(m => m.label || `${m.measurement_type} #${m.id.substring(0, 6)}`);

    const isValidForActivation = currentImage?.id &&
        measurementsToProcess.length === 2 &&
        calibration &&
        parseFloat(intervalValue) > 0;

    const handleDirectionChange = (event: SelectChangeEvent<'horizontal' | 'vertical'>) => {
        setDirection(event.target.value as 'horizontal' | 'vertical');
    };

    const handleSaveIntervalRegion = async () => {
        setSuccessMessage(null);
        setErrorMessage(null);

        if (!currentImage?.id || measurementsToProcess.length !== 2 || !calibration || parseFloat(intervalValue) <= 0) {
            setErrorMessage('Cannot save: Invalid settings, missing calibration, or incorrect number of measurements selected.');
            return;
        }

        const measurementData: MeasurementCreate = {
            image_id: currentImage.id,
            measurement_type: 'interval_region',
            points: [],
            value: 0,
            unit: calibration.unit || 'px',
            label: `Interval Region ${allMeasurements.length + 1}`,
            color: '#FFA500',
            figure_metadata: {
                source_measurement_id1: measurementsToProcess[0].id,
                source_measurement_id2: measurementsToProcess[1].id,
                interval_parameters: {
                    direction: direction,
                    interval_value: parseFloat(intervalValue),
                    interval_unit: calibration.unit || 'px'
                }
            },
        };

        try {
            const resultAction: any = await dispatch(createNewMeasurement(measurementData));
            if (createNewMeasurement.fulfilled.match(resultAction)) {
                setSuccessMessage('Interval Region saved successfully.');
            } else {
                const errorDetail = resultAction.payload as string || 'Failed to save Interval Region.';
                setErrorMessage(errorDetail);
            }
        } catch (error) {
            console.error('Error saving interval region:', error);
            setErrorMessage('An unexpected error occurred while saving.');
        }
    };

    return (
        <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 'medium', mb: 2 }}>Interval Measurement</Typography>

            {measurementsToProcess.length !== 2 && (
                <Alert severity="info" sx={{ mb: 2 }}>
                    Select exactly two compatible measurements (path or distance) to define the interval area.
                </Alert>
            )}
            {measurementsToProcess.length === 2 && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                    Using: {measurementNames.join(' and ')}
                </Typography>
            )}

            <Grid container spacing={2}>
                <Grid item xs={6}>
                    <FormControl fullWidth size="small">
                        <InputLabel id="direction-label">Direction</InputLabel>
                        <Select
                            labelId="direction-label"
                            value={direction}
                            label="Direction"
                            onChange={handleDirectionChange}
                        >
                            <MenuItem value="horizontal">Horizontal</MenuItem>
                            <MenuItem value="vertical">Vertical</MenuItem>
                        </Select>
                    </FormControl>
                </Grid>
                <Grid item xs={12}>
                    <Button
                        variant="contained"
                        color="primary"
                        onClick={handleSaveIntervalRegion}
                        disabled={!isValidForActivation}
                        fullWidth
                        sx={{ mt: 1 }}
                    >
                        Save Interval Region
                    </Button>
                </Grid>
            </Grid>
            {successMessage && <Alert severity="success" sx={{ mt: 2 }}>{successMessage}</Alert>}
            {errorMessage && <Alert severity="error" sx={{ mt: 2 }}>{errorMessage}</Alert>}
            <Divider sx={{ my: 3 }} />
        </Box>
    );
};

export default IntervalDistancePanel;
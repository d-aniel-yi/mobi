import React, { useState, useEffect } from 'react';
import {
    Box,
    Typography,
    Grid,
    TextField,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    Button,
    CircularProgress,
    Divider,
    SelectChangeEvent
} from '@mui/material';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { useToolContext } from '@core/components/layout/Layout';
import {
    updateExistingMeasurement,
    convertToEdgePolygonThunk,
} from '@core/store/slices/currentImageSlice';
import { fetchLabelClasses } from '@core/store/slices/labelClassSlice';
import { MeasurementUpdate, MeasurementType } from '@app-types/measurement';

interface SelectedMeasurementDetailsProps {
    selectedMeasurementIds: string[];
}

const SelectedMeasurementDetails: React.FC<SelectedMeasurementDetailsProps> = ({
    selectedMeasurementIds
}) => {
    const dispatch = useAppDispatch();
    const measurements = useAppSelector(state => state.currentImage.measurements);
    const isLoading = useAppSelector(state => state.app.loading);
    const { labelClasses } = useToolContext();
    const [label, setLabel] = useState('');
    const [selectedLabelClassIdLocal, setSelectedLabelClassIdLocal] = useState<string>('');
    const [measurementDetailsLoading, setMeasurementDetailsLoading] = useState(true);

    const isSingleSelection = selectedMeasurementIds.length === 1;
    const singleSelectedId = isSingleSelection ? selectedMeasurementIds[0] : null;
    const selectedMeasurement = singleSelectedId ? measurements.find(m => m.id === singleSelectedId) : null;

    useEffect(() => {
        if (labelClasses.length === 0) {
            setMeasurementDetailsLoading(true);
            dispatch(fetchLabelClasses()).finally(() => {
                setMeasurementDetailsLoading(false);
            });
        } else {
            setMeasurementDetailsLoading(false);
        }
    }, [labelClasses.length, dispatch]);

    useEffect(() => {
        if (selectedMeasurement) {
            setLabel(selectedMeasurement.label || '');
            setSelectedLabelClassIdLocal(selectedMeasurement.label_class_id || '');
        } else {
            setLabel('');
            setSelectedLabelClassIdLocal('');
        }
    }, [selectedMeasurement]);

    const handleLabelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setLabel(e.target.value);
    };

    const handleLabelSave = () => {
        if (selectedMeasurement && label !== selectedMeasurement.label) {
            const updateData: MeasurementUpdate = {
                image_id: selectedMeasurement.image_id,
                measurement_type: selectedMeasurement.measurement_type,
                label: label
            };
            dispatch(updateExistingMeasurement({
                measurementId: selectedMeasurement.id,
                data: updateData
            }));
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            handleLabelSave();
        }
    };

    const handleLabelClassChange = (event: SelectChangeEvent<string>) => {
        const newLabelClassId = event.target.value;
        setSelectedLabelClassIdLocal(newLabelClassId);

        if (selectedMeasurement && newLabelClassId !== selectedMeasurement.label_class_id) {
            const newLabelClass = labelClasses.find(lc => lc.id === newLabelClassId);
            const newColor = newLabelClass ? newLabelClass.color : selectedMeasurement.color;

            const updateData: MeasurementUpdate = {
                image_id: selectedMeasurement.image_id,
                measurement_type: selectedMeasurement.measurement_type,
                label_class_id: newLabelClassId || null,
                color: newColor
            };

            // Update label naming on class change
            // - Always update for polygons to `${ClassName}-N`
            // - For others, update when transitioning from no class (preserve behavior above)
            const hadNoClass = !selectedMeasurement.label_class_id;
            const currentLabel = (selectedMeasurement.label || '').trim();
            if (newLabelClass) {
                const measurementsForTypeAndClass = measurements.filter(
                    m => m.measurement_type === selectedMeasurement.measurement_type && m.label_class_id === newLabelClassId
                );
                const nextIndex = measurementsForTypeAndClass.length + 1;
                const newAutoLabel = `${newLabelClass.name}-${nextIndex}`;
                const isPolygon = selectedMeasurement.measurement_type === 'polygon';
                if (isPolygon) {
                    (updateData as any).label = newAutoLabel;
                    setLabel(newAutoLabel);
                } else if (hadNoClass) {
                    if (!currentLabel || /^(poly|path|rect|dist|ang|edge)/i.test(currentLabel)) {
                        (updateData as any).label = newAutoLabel;
                        setLabel(newAutoLabel);
                    }
                }
            }
            dispatch(updateExistingMeasurement({
                measurementId: selectedMeasurement.id,
                data: updateData
            }));
        }
    };

    if (!isSingleSelection) {
        if (selectedMeasurementIds.length > 1) {
            return <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                {selectedMeasurementIds.length} items selected. Bulk actions may be available in the future.
            </Typography>;
        }
        return null;
    }

    if (!selectedMeasurement) return null;

    let displayValue, displayUnit;
    if (selectedMeasurement.measurement_type === 'interval_region') {
        displayValue = selectedMeasurement.value;
        displayUnit = selectedMeasurement.unit;
    } else {
        displayValue = selectedMeasurement.value;
        displayUnit = selectedMeasurement.unit;
    }

    const handleSnapToEdges = () => {
        if (selectedMeasurement && selectedMeasurement.measurement_type === 'polygon' && selectedMeasurement.tool_mode !== 'edge_path') {
            dispatch(convertToEdgePolygonThunk(selectedMeasurement.id));
        }
    };

    const formattedMeasurementType = (type: MeasurementType) => {
        switch (type) {
            case 'polygon':
                return 'Polygon';
            case 'edge_polygon':
                return 'Edge-Snapped Polygon';
            case 'edge_path':
                return 'Edge Path';
            default:
                return type.charAt(0).toUpperCase() + type.slice(1);
        }
    };

    return <Box sx={{ mb: 1.5 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 'medium', mb: 1 }}>Selected Measurement</Typography>
        <Grid container spacing={1}>
            {/* Row 1: Label and Label Class */}
            <Grid item xs={['rectangle','polygon'].includes(selectedMeasurement.measurement_type) ? 6 : 12}>
                <TextField label="Label" fullWidth value={label} onChange={handleLabelChange} onBlur={handleLabelSave} onKeyDown={handleKeyDown} size="small" />
            </Grid>
            {['rectangle','polygon'].includes(selectedMeasurement.measurement_type) && (
                <Grid item xs={6}>
                    <FormControl fullWidth size="small" disabled={measurementDetailsLoading}>
                        <InputLabel id="measurement-label-class-select-label">Label Class</InputLabel>
                        <Select
                            labelId="measurement-label-class-select-label"
                            value={selectedLabelClassIdLocal}
                            label="Label Class"
                            onChange={handleLabelClassChange}
                        >
                            <MenuItem value="">
                                <em>None</em>
                            </MenuItem>
                            {labelClasses.map((cls) => (
                                <MenuItem key={cls.id} value={cls.id}>
                                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                        <Box sx={{ width: 16, height: 16, backgroundColor: cls.color, marginRight: 1, border: '1px solid #ccc', borderRadius: '50%' }} />
                                        {cls.name}
                                    </Box>
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                </Grid>
            )}
            
            {/* Row 2: Value, Tool Mode, and Type */}
            <Grid item xs={4}>
                <TextField
                    label="Value"
                    fullWidth
                    value={typeof displayValue === 'number' ? `${displayValue.toFixed(2)} ${displayUnit}` : 'N/A'}
                    InputProps={{ readOnly: true }}
                    size="small"
                />
            </Grid>
            <Grid item xs={4}>
                <TextField
                    label="Tool Mode"
                    fullWidth
                    value={selectedMeasurement.tool_mode || 'standard'}
                    InputProps={{ readOnly: true }}
                    size="small"
                />
            </Grid>
            <Grid item xs={4}>
                <TextField
                    label="Type"
                    fullWidth
                    value={formattedMeasurementType(selectedMeasurement.measurement_type)}
                    InputProps={{ readOnly: true }}
                    size="small"
                />
            </Grid>
        </Grid>
        {selectedMeasurement.measurement_type === 'polygon' && selectedMeasurement.tool_mode !== 'edge_path' && (
            <Button
                variant="contained"
                onClick={handleSnapToEdges}
                disabled={isLoading}
                fullWidth
                sx={{ mt: 1.5, mb: 0.5 }}
            >
                {isLoading ? <CircularProgress size={24} /> : 'Snap to Edges'}
            </Button>
        )}
        <Divider sx={{ my: 2 }} />
    </Box>;
};

export default SelectedMeasurementDetails;
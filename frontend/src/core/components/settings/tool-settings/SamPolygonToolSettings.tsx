import React, { useEffect, useState } from 'react';
import {
    Box,
    Typography,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    ToggleButtonGroup,
    ToggleButton
} from '@mui/material';
import { useToolContext } from '@core/components/layout/Layout';
import SnappingToggle from '@core/components/settings/shared/SnappingToggle';
import { useAppDispatch } from '@core/hooks/redux';
import { fetchLabelClasses } from '@core/store/slices/labelClassSlice';

const SamPolygonToolSettings: React.FC = () => {
    const dispatch = useAppDispatch();
    const { samPromptType, setSamPromptType, labelClasses, selectedLabelClassId, setSelectedLabelClassId } = useToolContext();
    const [labelClassesLoading, setLabelClassesLoading] = useState(true);

    useEffect(() => {
        dispatch(fetchLabelClasses()).finally(() => setLabelClassesLoading(false));
    }, [dispatch]);

    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                SAM Polygon Tool Settings
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                Click on the image to place a point prompt, or click and drag to draw a box prompt (if selected below), for the Segment Anything Model.
            </Typography>

            <FormControl component="fieldset" sx={{ mt: 2, mb: 2 }}>
                <Typography variant="caption" display="block" gutterBottom sx={{ fontWeight: 'medium' }}>
                    SAM Input Prompt Type
                </Typography>
                <ToggleButtonGroup
                    value={samPromptType}
                    exclusive
                    onChange={(event, newMode) => {
                        if (newMode !== null) {
                            setSamPromptType(newMode as 'point' | 'box');
                        }
                    }}
                    aria-label="SAM Input Prompt Type"
                    size="small"
                >
                    <ToggleButton value="point" aria-label="Point Prompt">
                        Point
                    </ToggleButton>
                    <ToggleButton value="box" aria-label="Box Prompt">
                        Box
                    </ToggleButton>
                </ToggleButtonGroup>
            </FormControl>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                SAM will use: {samPromptType === 'point' ? 'Point Prompt' : 'Box Prompt'}.
            </Typography>

            {/* Default Label Class for SAM-generated polygons */}
            <FormControl fullWidth size="small" disabled={labelClassesLoading} sx={{ mt: 1 }}>
                <InputLabel id="sam-label-class-select-label">Default Label Class</InputLabel>
                <Select
                    labelId="sam-label-class-select-label"
                    value={selectedLabelClassId || ''}
                    label="Default Label Class"
                    onChange={(e) => setSelectedLabelClassId(e.target.value)}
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

            <SnappingToggle />
        </Box>
    );
};

export default SamPolygonToolSettings;
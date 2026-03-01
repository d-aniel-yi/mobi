import React, { useEffect, useState } from 'react';
import {
    Box,
    Typography,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    SelectChangeEvent,
} from '@mui/material';
import { useToolContext } from '@core/components/layout/Layout';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { fetchLabelClasses } from '@core/store/slices/labelClassSlice';
import { LabelClass } from '@services/api';

const RectangleToolSettings: React.FC = () => {
    const dispatch = useAppDispatch();
    const { selectedLabelClassId, setSelectedLabelClassId, labelClasses } = useToolContext();
    const [labelClassesLoading, setLabelClassesLoading] = useState(true);

    useEffect(() => {
        dispatch(fetchLabelClasses()).finally(() => {
            setLabelClassesLoading(false);
        });
    }, [dispatch]);

    const handleLabelClassChange = (event: SelectChangeEvent<string>) => {
        setSelectedLabelClassId(event.target.value);
    };

    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Rectangle Tool Settings
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                Click to define the first corner, then click again for the opposite corner to create a rectangle.
            </Typography>

            <FormControl fullWidth size="small" disabled={labelClassesLoading} sx={{ mt: 2 }}>
                <InputLabel id="label-class-select-label">Default Label Class</InputLabel>
                <Select
                    labelId="label-class-select-label"
                    value={selectedLabelClassId}
                    label="Default Label Class"
                    onChange={handleLabelClassChange}
                >
                    <MenuItem value="">
                        <em>None</em>
                    </MenuItem>
                    {labelClasses.map((cls: LabelClass) => (
                        <MenuItem key={cls.id} value={cls.id}>
                            <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                <Box sx={{ width: 16, height: 16, backgroundColor: cls.color, marginRight: 1, border: '1px solid #ccc', borderRadius: '50%' }} />
                                {cls.name}
                            </Box>
                        </MenuItem>
                    ))}
                </Select>
            </FormControl>
        </Box>
    );
};

export default RectangleToolSettings;
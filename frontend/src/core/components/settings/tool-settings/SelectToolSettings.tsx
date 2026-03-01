import React from 'react';
import {
    Box,
    Typography
} from '@mui/material';
import SnappingToggle from '@core/components/settings/shared/SnappingToggle';

const SelectToolSettings: React.FC = () => {
    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Select Tool
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{
                mb: 2,
                lineHeight: 1.5
            }}>Select measurements to edit or perform actions.</Typography>
            <SnappingToggle />
        </Box>
    );
};

export default SelectToolSettings;
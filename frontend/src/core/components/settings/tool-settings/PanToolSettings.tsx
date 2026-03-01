import React from 'react';
import {
    Box,
    Typography
} from '@mui/material';

const PanToolSettings: React.FC = () => {
    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Pan Tool
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>No settings available.</Typography>
        </Box>
    );
};

export default PanToolSettings;
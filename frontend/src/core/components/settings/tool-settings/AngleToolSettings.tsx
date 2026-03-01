import React from 'react';
import {
    Box,
    Typography
} from '@mui/material';
import SnappingToggle from '@core/components/settings/shared/SnappingToggle';

const AngleToolSettings: React.FC = () => {
    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Angle Tool Settings
            </Typography>
            <Box sx={{ mb: 2 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                    Place 3 points to measure an angle. The second point serves as the vertex.
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                    <strong>Tip:</strong> Hold <kbd>Shift</kbd> while placing the third point to lock it to either
                    horizontal or vertical axis from the vertex.
                </Typography>
            </Box>
            <SnappingToggle />
        </Box>
    );
};

export default AngleToolSettings;
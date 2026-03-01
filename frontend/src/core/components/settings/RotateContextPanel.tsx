import React, { useState } from 'react';
import { Box, Typography, TextField, Button } from '@mui/material';
import { useAppSelector } from '@core/hooks/redux';
import { useToolContext } from '@core/components/layout/Layout';

const RotateContextPanel: React.FC = () => {
    const { rotateToolMode, applyRotation } = useToolContext();
    const currentImage = useAppSelector(state => state.currentImage.currentImage);
    const { isFolderSelected } = useAppSelector(state => state.imageList);
    const [angle, setAngle] = useState<number>(0);
    const isImageLoaded = !!currentImage?.id;

    const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        let value = parseFloat(event.target.value);
        if (isNaN(value)) {
            value = 0;
        } else {
            value = Math.max(-180, Math.min(180, value));
        }
        setAngle(value);
    };

    const handleApplyClick = () => {
        applyRotation(angle);
    };

    const isDisabled = !isImageLoaded && !isFolderSelected;

    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="subtitle1" gutterBottom>
                Rotate {isFolderSelected ? "Folder" : "Image"}
            </Typography>

            {rotateToolMode === 'manual' && (
                <>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <TextField
                            label="Angle"
                            value={angle}
                            onChange={handleInputChange}
                            size="small"
                            type="number"
                            inputProps={{ step: 1, min: -180, max: 180, style: { textAlign: 'right' } }}
                            sx={{ flexGrow: 1 }}
                            disabled={isDisabled}
                        />
                        <Typography variant="body2">°</Typography>
                    </Box>

                    <Typography variant="caption" display="block" gutterBottom sx={{ mb: 2 }}>
                        Enter an angle between -180° and 180°.
                    </Typography>

                    <Button
                        variant="contained"
                        fullWidth
                        onClick={handleApplyClick}
                        disabled={isDisabled}
                    >
                        Apply Rotation
                    </Button>
                </>
            )}

            {rotateToolMode === 'align' && (
                <Typography variant="body2" color="text.secondary">
                    Click and drag on the image to draw a line that you want to be perfectly horizontal or vertical.
                </Typography>
            )}
        </Box>
    );
};

export default RotateContextPanel; 
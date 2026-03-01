import React, { useState } from 'react';
import { Box, Slider, Typography, IconButton, Tooltip } from '@mui/material';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import TuneIcon from '@mui/icons-material/Tune';
import BaseImageProcessingPanel from '../BaseImageProcessingPanel';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { adjustImage } from '@core/store/slices/currentImageSlice';

const ContrastBrightnessPanel: React.FC = () => {
    const dispatch = useAppDispatch();
    const currentImage = useAppSelector(state => state.currentImage.currentImage);
    const [contrast, setContrast] = useState(1.0);
    const [brightness, setBrightness] = useState(0);

    const handleApply = async () => {
        if (currentImage) {
            await dispatch(adjustImage({ 
                imageId: currentImage.id, 
                params: { 
                    autoAdjust: false,
                    contrast, 
                    brightness 
                } 
            }));
        }
    };

    const handleReset = () => {
        setContrast(1.0);
        setBrightness(0);
    };

    const controls = (
        <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box>
                <Typography gutterBottom>Contrast: {contrast.toFixed(2)}</Typography>
                <Slider
                    value={contrast}
                    onChange={(_, value) => setContrast(value as number)}
                    aria-labelledby="contrast-slider"
                    min={0}
                    max={3}
                    step={0.01}
                />
            </Box>
            <Box>
                <Typography gutterBottom>Brightness: {brightness}</Typography>
                <Slider
                    value={brightness}
                    onChange={(_, value) => setBrightness(value as number)}
                    aria-labelledby="brightness-slider"
                    min={-100}
                    max={100}
                    step={1}
                />
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Tooltip title="Reset Contrast & Brightness">
                    <IconButton onClick={handleReset} size="small">
                        <RestartAltIcon />
                    </IconButton>
                </Tooltip>
            </Box>
        </Box>
    );

    return (
        <BaseImageProcessingPanel
            title="Contrast & Brightness"
            actionIcon={<TuneIcon />}
            onApply={handleApply}
            onReset={handleReset}
            controlsSection={controls}
        />
    );
};

export default ContrastBrightnessPanel;

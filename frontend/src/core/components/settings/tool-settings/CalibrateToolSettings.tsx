import React, { useState, useEffect } from 'react';
import {
    Box,
    Typography,
    Grid,
    TextField,
    MenuItem,
    Button,
    Alert,
    Tooltip,
    IconButton,
} from '@mui/material';
import StraightenIcon from '@mui/icons-material/Straighten';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { saveImageScale } from '@core/store/slices/currentImageSlice';
import { saveImagesScale } from '@core/store/slices/imageListSlice';
import { calculateDistance } from '@core/utils/geometry';
import SnappingToggle from '@core/components/settings/shared/SnappingToggle';
import { AVAILABLE_UNITS } from '../shared/constants';

const CalibrateToolSettings: React.FC = () => {
    const dispatch = useAppDispatch();
    const { calibrationLinePoints, currentImage } = useAppSelector((state) => state.currentImage);
    const { selectedFolder, isFolderSelected, images } = useAppSelector((state) => state.imageList);
    const error = useAppSelector(state => state.app.error);

    const [realWorldValue, setRealWorldValue] = useState<string>('10');
    const [unit, setUnit] = useState<string>('mm');
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [manualPixelLength, setManualPixelLength] = useState<string>('');
    const [isUsingManualPixelLength, setIsUsingManualPixelLength] = useState<boolean>(false);

    const drawnPixelLength = calibrationLinePoints && calibrationLinePoints.length === 2 ? calculateDistance(calibrationLinePoints[0], calibrationLinePoints[1]) : null;
    const pixelLength = isUsingManualPixelLength && manualPixelLength ? parseFloat(manualPixelLength) : drawnPixelLength;

    useEffect(() => {
        if (drawnPixelLength && !isUsingManualPixelLength) {
            setManualPixelLength(drawnPixelLength.toFixed(2));
        }
    }, [drawnPixelLength, isUsingManualPixelLength]);

    const handlePixelLengthChange = (value: string) => {
        setManualPixelLength(value);
        setIsUsingManualPixelLength(true);
    };

    const handleUseDrawnLine = () => {
        if (drawnPixelLength) {
            setManualPixelLength(drawnPixelLength.toFixed(2));
            setIsUsingManualPixelLength(false);
        }
    };

    const handleSetScale = () => {
        if (!pixelLength || !realWorldValue) return;
        const realWorldValueNum = parseFloat(realWorldValue);
        setSuccessMessage(null);

        if (currentImage?.id && !isFolderSelected) {
            dispatch(saveImageScale({
                imageId: currentImage.id,
                pixelLength,
                realWorldValue: realWorldValueNum,
                unit
            })).unwrap()
                .then(() => {
                    setSuccessMessage('Scale successfully applied to image.');
                })
                .catch((err: any) => {
                    console.error('Error applying scale:', err);
                });
        } else if (isFolderSelected && selectedFolder) {
            const imageIdsInFolder = images
                .filter(img => img.relative_path === selectedFolder || img.relative_path.startsWith(selectedFolder + '/'))
                .map(img => img.id);

            if (imageIdsInFolder.length === 0) {
                console.warn('No images found in the selected folder to apply scale.');
                return;
            }

            dispatch(saveImagesScale({
                image_ids: imageIdsInFolder,
                pixelLength,
                realWorldValue: realWorldValueNum,
                unit
            })).unwrap()
                .then((result) => {
                    const count = 'processed_count' in result ? result.processed_count : imageIdsInFolder.length;
                    setSuccessMessage(`Scale successfully applied to ${count} image(s) in folder.`);
                })
                .catch((err: any) => {
                    console.error('Error applying scale to folder:', err);
                });
        }
    };

    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Calibration Tool
            </Typography>

            <Box>
                {(currentImage || isFolderSelected) && <Typography variant="body2" sx={{ mb: 2, fontStyle: 'italic', lineHeight: 1.5 }}>
                    Target: {isFolderSelected ? selectedFolder?.split('/').pop() || selectedFolder : currentImage?.original_filename || 'Current Image'}
                </Typography>}

                {successMessage && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccessMessage(null)}>
                    {successMessage}
                </Alert>}

                {error && <Alert severity="error" sx={{ mb: 2 }}>
                    {error}
                </Alert>}

                <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                    {isFolderSelected ? "Draw a line on a known feature to set the scale for all images in this folder." : "Draw a line on a known feature to set the scale."}
                </Typography>

                <Grid container spacing={2} sx={{ mb: 2 }}>
                    <Grid item xs={12}>
                        <TextField
                            label="Pixel Length"
                            type="number"
                            fullWidth
                            value={manualPixelLength}
                            onChange={e => handlePixelLengthChange(e.target.value)}
                            InputProps={{
                                inputProps: { min: 0.01, step: "any" },
                                endAdornment: (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        {drawnPixelLength && isUsingManualPixelLength && (
                                            <Tooltip title={`Use drawn line value: ${drawnPixelLength.toFixed(2)}px`}>
                                                <IconButton
                                                    size="small"
                                                    onClick={handleUseDrawnLine}
                                                >
                                                    <StraightenIcon fontSize="small" />
                                                </IconButton>
                                            </Tooltip>
                                        )}
                                        <Typography variant="caption" sx={{ ml: 0.5 }}>px</Typography>
                                    </Box>
                                )
                            }}
                            helperText={
                                drawnPixelLength
                                    ? (isUsingManualPixelLength
                                        ? `Drawn line available: ${drawnPixelLength.toFixed(2)}px (click ruler icon to use)`
                                        : `Using drawn line: ${drawnPixelLength.toFixed(2)}px`)
                                    : "Enter pixel length manually or draw a calibration line"
                            }
                            size="small"
                        />
                    </Grid>
                    <Grid item xs={6}>
                        <TextField label="Real-world Length" type="number" fullWidth value={realWorldValue} onChange={e => setRealWorldValue(e.target.value)} inputProps={{
                            min: "0.001",
                            step: "0.001"
                        }} size="small" disabled={!pixelLength} />
                    </Grid>
                    <Grid item xs={6}>
                        <TextField select label="Unit" fullWidth value={unit} onChange={e => setUnit(e.target.value)} size="small" disabled={!pixelLength}>
                            {AVAILABLE_UNITS.map(option => <MenuItem key={option.value} value={option.value}>
                                {option.label}
                            </MenuItem>)}
                        </TextField>
                    </Grid>
                </Grid>

                <Box sx={{ display: 'flex', gap: 2, mb: 2 }}>
                    <Button variant="outlined" size="small" disabled={!pixelLength} onClick={() => {
                        setRealWorldValue('10');
                        setUnit('mm');
                    }} sx={{ minWidth: '80px' }}>
                        Reset
                    </Button>
                    <Button variant="contained" fullWidth disabled={!pixelLength || !realWorldValue || parseFloat(realWorldValue) <= 0} onClick={handleSetScale}>
                        {isFolderSelected ? 'Apply to Folder' : 'Apply to Image'}
                    </Button>
                </Box>
                <SnappingToggle />
            </Box>
        </Box>
    );
}

export default CalibrateToolSettings;

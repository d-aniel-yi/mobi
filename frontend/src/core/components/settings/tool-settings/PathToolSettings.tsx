import React from 'react';
import {
    Box,
    Typography,
    Grid,
    TextField,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    FormControlLabel,
    Switch,
    Divider,
} from '@mui/material';
import { useToolContext } from '@core/components/layout/Layout';
import SnappingToggle from '@core/components/settings/shared/SnappingToggle';

const PathToolSettings: React.FC = () => {
    const {
        pathToolMode,
        graphGaussianSigma,
        setGraphGaussianSigma,
        graphSnapRadiusPercent,
        setGraphSnapRadiusPercent,
        graphEdgeMethod,
        setGraphEdgeMethod,
        graphCannyThreshold1,
        setGraphCannyThreshold1,
        graphCannyThreshold2,
        setGraphCannyThreshold2,
        graphEnableDenoise,
        setGraphEnableDenoise,
        graphDenoiseStrength,
        setGraphDenoiseStrength,
        graphBaseCost,
        setGraphBaseCost,
    } = useToolContext();

    if (pathToolMode === 'edge_path') {
        return (
            <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                    Edge Path Tool Settings
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                    Place control points to define the initial path. The path will be automatically refined to follow the nearest edge using graph search (Live Wire).
                </Typography>

                <Typography variant="subtitle2" sx={{ mt: 2, mb: 2, fontWeight: 'medium' }}>Graph Search Parameters</Typography>
                <Grid container spacing={2}>
                    <Grid item xs={6}>
                        <TextField
                            label="Blur Sigma"
                            type="number"
                            fullWidth
                            value={graphGaussianSigma}
                            onChange={e => setGraphGaussianSigma(parseFloat(e.target.value) || 0)}
                            inputProps={{ min: 0, step: 0.1 }}
                            size="small"
                            helperText="Gaussian blur before edge detection."
                        />
                    </Grid>
                    <Grid item xs={6}>
                        <TextField
                            label="Snap Radius (%)"
                            type="number"
                            fullWidth
                            value={graphSnapRadiusPercent}
                            onChange={e => setGraphSnapRadiusPercent(parseFloat(e.target.value) || 0)}
                            inputProps={{ min: 0, max: 100, step: 1 }}
                            size="small"
                            helperText="Point snap search radius (% of image size)."
                        />
                    </Grid>
                    <Grid item xs={12}>
                        <FormControl fullWidth size="small">
                            <InputLabel>Edge Method</InputLabel>
                            <Select
                                label="Edge Method"
                                value={graphEdgeMethod}
                                onChange={e => setGraphEdgeMethod(e.target.value as 'sobel' | 'canny' | 'laplacian')}
                            >
                                <MenuItem value={'sobel'}>Sobel</MenuItem>
                                <MenuItem value={'canny'}>Canny</MenuItem>
                                <MenuItem value={'laplacian'}>Laplacian</MenuItem>
                            </Select>
                        </FormControl>
                    </Grid>
                    {graphEdgeMethod === 'canny' && (
                        <>
                            <Grid item xs={6}>
                                <TextField
                                    label="Canny Thresh 1"
                                    type="number"
                                    fullWidth
                                    value={graphCannyThreshold1}
                                    onChange={e => setGraphCannyThreshold1(parseInt(e.target.value) || 0)}
                                    inputProps={{ min: 1, step: 1 }}
                                    size="small"
                                    helperText="Lower Canny threshold."
                                />
                            </Grid>
                            <Grid item xs={6}>
                                <TextField
                                    label="Canny Thresh 2"
                                    type="number"
                                    fullWidth
                                    value={graphCannyThreshold2}
                                    onChange={e => setGraphCannyThreshold2(parseInt(e.target.value) || 0)}
                                    inputProps={{ min: 1, step: 1 }}
                                    size="small"
                                    helperText="Upper Canny threshold."
                                />
                            </Grid>
                        </>
                    )}
                    <Grid item xs={6} sx={{ display: 'flex', alignItems: 'center' }}>
                        <FormControlLabel
                            control={<Switch checked={graphEnableDenoise} onChange={(e) => setGraphEnableDenoise(e.target.checked)} size="small" />}
                            label="Denoise"
                            labelPlacement="start"
                            sx={{ ml: 0, justifyContent: 'space-between', width: '100%' }}
                        />
                    </Grid>
                    {graphEnableDenoise && (
                        <Grid item xs={6}>
                            <TextField
                                label="Denoise Strength"
                                type="number"
                                fullWidth
                                value={graphDenoiseStrength}
                                onChange={e => setGraphDenoiseStrength(parseFloat(e.target.value) || 0)}
                                inputProps={{ min: 0.1, step: 0.1 }}
                                size="small"
                                helperText="Denoising strength factor."
                            />
                        </Grid>
                    )}
                    <Grid item xs={6}>
                        <TextField
                            label="Base Cost"
                            type="number"
                            fullWidth
                            value={graphBaseCost}
                            onChange={e => setGraphBaseCost(parseFloat(e.target.value) || 0)}
                            inputProps={{ min: 0, step: 0.05 }}
                            size="small"
                            helperText="Cost per step (penalizes length)."
                        />
                    </Grid>
                </Grid>

                <Divider sx={{ my: 2 }} />
                <SnappingToggle />
            </Box>
        );
    }

    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Path Tool Settings
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                Click to place points for a polyline path measurement.
            </Typography>
            <SnappingToggle />
        </Box>
    );
};

export default PathToolSettings;
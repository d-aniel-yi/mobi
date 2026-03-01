import React, { useEffect, useState } from 'react';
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
import { useAppDispatch } from '@core/hooks/redux';
import { fetchLabelClasses } from '@core/store/slices/labelClassSlice';
import SnappingToggle from '@core/components/settings/shared/SnappingToggle';

const PolygonToolSettings: React.FC = () => {
    const dispatch = useAppDispatch();
    const {
        polygonToolMode,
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
        // Label class support from tool context
        labelClasses,
        selectedLabelClassId: selectedPolygonLabelClassId,
        setSelectedLabelClassId: setSelectedPolygonLabelClassId,
    } = useToolContext();

    const [labelClassesLoading, setLabelClassesLoading] = useState(true);
    useEffect(() => {
        dispatch(fetchLabelClasses()).finally(() => setLabelClassesLoading(false));
    }, [dispatch]);

    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Polygon Tool Settings
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                Click to place points for a polygon area measurement.
            </Typography>

            <Divider sx={{ my: 2 }} />

            <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.5 }}>
                Current Drawing Mode: {polygonToolMode === 'edge_path' ? 'Edge Snap' : 'Standard'}.
            </Typography>

            {polygonToolMode === 'edge_path' && <>
                <Typography variant="subtitle2" sx={{ mt: 2, mb: 2, fontWeight: 'medium' }}>Edge Snap Refinement Parameters</Typography>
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
                            inputProps={{ min: 0, max: 1000, step: 1 }}
                            size="small"
                            helperText="Vertex snap search radius (% of image size)."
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
            </>}
            {/* Default Label Class for Polygon tool */}
            <FormControl fullWidth size="small" disabled={labelClassesLoading} sx={{ mt: 1 }}>
                <InputLabel id="polygon-label-class-select-label">Default Label Class</InputLabel>
                <Select
                    labelId="polygon-label-class-select-label"
                    value={selectedPolygonLabelClassId}
                    label="Default Label Class"
                    onChange={(e) => setSelectedPolygonLabelClassId(e.target.value)}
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
}

export default PolygonToolSettings;
import React, { useState, useMemo } from 'react';
import { Box, Typography, Button, Divider, TextField, Dialog, DialogActions, DialogContent, DialogTitle, CircularProgress, Alert } from '@mui/material';
import { useToolContext, useMeasurementSelectionContext } from '@core/components/layout/Layout';
import { useAppSelector } from '@core/hooks/redux';
import { apiCreateTemplate } from '@services/api';
import { TemplateCreatePayload } from 'types/template';

// Import the new tool-specific setting panels
import ContrastBrightnessPanel from './image-adjustment/ContrastBrightnessPanel';
import ThresholdPanel from './ThresholdPanel';
import EdgeFilterPanel from './EdgeFilterPanel';
import FilterPanel from './FilterPanel';
import RotateContextPanel from './RotateContextPanel';
import CropContextPanel from './CropContextPanel';
import CalibrateToolSettings from './tool-settings/CalibrateToolSettings';
import DistanceToolSettings from './tool-settings/DistanceToolSettings';
import AngleToolSettings from './tool-settings/AngleToolSettings';
import PathToolSettings from './tool-settings/PathToolSettings';
import PolygonToolSettings from './tool-settings/PolygonToolSettings';
import SamPolygonToolSettings from './tool-settings/SamPolygonToolSettings';
import RectangleToolSettings from './tool-settings/RectangleToolSettings';
import TemplateMatchToolSettings from './tool-settings/TemplateMatchToolSettings';
import PanToolSettings from './tool-settings/PanToolSettings';
import SelectToolSettings from './tool-settings/SelectToolSettings';
import LabelingSettings from './LabelingSettings';

// Import shared components
import SelectedMeasurementDetails from './shared/SelectedMeasurementDetails';
import IntervalDistancePanel from './shared/IntervalDistancePanel';

const ContextualSettingsPanel: React.FC = () => {
    const { activeToolType } = useToolContext();
    const { selectedMeasurementIds } = useMeasurementSelectionContext();
    const { currentImage, measurements } = useAppSelector((state) => state.currentImage);
    const { isFolderSelected } = useAppSelector((state) => state.imageList);

    const [isDefiningTemplate, setIsDefiningTemplate] = useState(false);
    const [templateName, setTemplateName] = useState('');
    const [templateDescription, setTemplateDescription] = useState('');
    const [templateError, setTemplateError] = useState<string | null>(null);
    const [templateSaving, setTemplateSaving] = useState(false);
    const [roiForDialog, setRoiForDialog] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

    const showDefineTemplateButton = useMemo(() => {
        if (selectedMeasurementIds.length === 1 && currentImage?.id) {
            const selectedMeasurement = measurements.find(m => m.id === selectedMeasurementIds[0]);
            return selectedMeasurement?.measurement_type === 'rectangle' && selectedMeasurement.points.length >= 2;
        }
        return false;
    }, [selectedMeasurementIds, currentImage, measurements]);

    const handleStartDefineTemplate = () => {
        if (selectedMeasurementIds.length === 1 && currentImage?.id) {
            const selectedMeasurement = measurements.find(m => m.id === selectedMeasurementIds[0]);
            if (selectedMeasurement && selectedMeasurement.measurement_type === 'rectangle' && selectedMeasurement.points.length === 4) {
                const derivedRoi = {
                    x: Math.min(...selectedMeasurement.points.map(p => p.x)),
                    y: Math.min(...selectedMeasurement.points.map(p => p.y)),
                    width: Math.max(...selectedMeasurement.points.map(p => p.x)) - Math.min(...selectedMeasurement.points.map(p => p.x)),
                    height: Math.max(...selectedMeasurement.points.map(p => p.y)) - Math.min(...selectedMeasurement.points.map(p => p.y)),
                };
                if (derivedRoi.width > 0 && derivedRoi.height > 0) {
                    setRoiForDialog(derivedRoi);
                    setTemplateName('');
                    setTemplateDescription('');
                    setTemplateError(null);
                    setIsDefiningTemplate(true);
                }
            }
        }
    };

    const handleCancelDefineTemplate = () => {
        setIsDefiningTemplate(false);
        setRoiForDialog(null);
    };

    const handleSaveTemplate = async () => {
        if (!templateName.trim() || !roiForDialog || !currentImage?.id) {
            setTemplateError('Template name and ROI are required.');
            return;
        }
        setTemplateError(null);
        setTemplateSaving(true);
        const payload: TemplateCreatePayload = {
            name: templateName.trim(),
            source_image_id: currentImage.id,
            template_roi_x: Math.round(roiForDialog.x),
            template_roi_y: Math.round(roiForDialog.y),
            template_roi_width: Math.round(roiForDialog.width),
            template_roi_height: Math.round(roiForDialog.height),
            description: templateDescription.trim() || undefined,
        };
        try {
            const response = await apiCreateTemplate(payload);
            if (response.success) {
                handleCancelDefineTemplate();
            } else {
                setTemplateError(response.error || 'Failed to save template.');
            }
        } catch (error) {
            setTemplateError('An unexpected error occurred.');
        } finally {
            setTemplateSaving(false);
        }
    };

    const renderToolSettings = () => {
        switch (activeToolType) {
            case 'contrastbrightness': return <ContrastBrightnessPanel />;
            case 'threshold': return <ThresholdPanel />;
            case 'detection': return <EdgeFilterPanel />;
            case 'filter': return <FilterPanel />;
            case 'rotate': return <RotateContextPanel />;
            case 'crop': return <CropContextPanel />;
            case 'calibrate': return <CalibrateToolSettings />;
            case 'distance': return <DistanceToolSettings />;
            case 'angle': return <AngleToolSettings />;
            case 'path': return <PathToolSettings />;
            case 'polygon': return <PolygonToolSettings />;
            case 'samPolygon': return <SamPolygonToolSettings />;
            case 'rectangle': return <RectangleToolSettings />;
            case 'templateMatch': return <TemplateMatchToolSettings />;
            case 'pan': return <PanToolSettings />;
            case 'select': return <SelectToolSettings />;
            case 'labeling': return <LabelingSettings />;
            default:
                return (
                    <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                            Tool Settings
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                            No specific settings available for this tool.
                        </Typography>
                    </Box>
                );
        }
    };

    if (!currentImage && !isFolderSelected) {
        return (
            <Box sx={{ flexGrow: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', justifyContent: 'center', p: 1 }}>
                <Box sx={{ mx: 2, my: 4, textAlign: 'center' }}>
                    <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                        No image or folder selected
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5, lineHeight: 1.4 }}>
                        Select an image or folder to view settings
                    </Typography>
                </Box>
            </Box>
        );
    }

    return (
        <Box sx={{ flexGrow: 1, overflow: 'auto', p: 1 }}>
            {renderToolSettings()}
            
            {selectedMeasurementIds.length > 0 && (
                <Box sx={{ mx: 2, mb: 2, pt: 1 }}>
                    <SelectedMeasurementDetails selectedMeasurementIds={selectedMeasurementIds} />
                    {isDefiningTemplate ? (
                        <Box sx={{ mt: 3 }}>
                            <Typography variant="subtitle2" gutterBottom sx={{ fontWeight: 'medium' }}>Define New Template</Typography>
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <TextField autoFocus margin="dense" id="templateName" label="Template Name" type="text" fullWidth variant="outlined" value={templateName} onChange={(e) => setTemplateName(e.target.value)} error={!!templateError} helperText={templateError} size="small" />
                                <TextField margin="dense" id="templateDescription" label="Description (Optional)" type="text" fullWidth multiline rows={3} variant="outlined" value={templateDescription} onChange={(e) => setTemplateDescription(e.target.value)} size="small" />
                            </Box>
                            {roiForDialog && currentImage?.id && (
                                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5, lineHeight: 1.4 }}>
                                    Source: {currentImage.original_filename || currentImage.id.substring(0, 8)} | ROI: x:{roiForDialog.x.toFixed(0)}, y:{roiForDialog.y.toFixed(0)}, w:{roiForDialog.width.toFixed(0)}, h:{roiForDialog.height.toFixed(0)}
                                </Typography>
                            )}
                            {templateError && <Alert severity="error" sx={{ mt: 2 }}>{templateError}</Alert>}
                            <Box sx={{ display: 'flex', gap: 1.5, mt: 2 }}>
                                <Button onClick={handleCancelDefineTemplate} color="primary" variant="outlined" size="small" sx={{ minWidth: '80px' }}>
                                    Cancel
                                </Button>
                                <Button onClick={handleSaveTemplate} color="primary" variant="contained" disabled={templateSaving} size="small" sx={{ flex: 1 }}>
                                    {templateSaving ? <CircularProgress size={20} /> : 'Save Template'}
                                </Button>
                            </Box>
                            <Divider sx={{ my: 3 }} />
                        </Box>
                    ) : (
                        showDefineTemplateButton && (
                            <Box sx={{ mt: 2, mb: 2 }}>
                                <Button variant="contained" onClick={handleStartDefineTemplate} fullWidth>
                                    Create Template from Selection
                                </Button>
                                <Divider sx={{ my: 3 }} />
                            </Box>
                        )
                    )}
                    {!isDefiningTemplate && <IntervalDistancePanel />}
                </Box>
            )}
        </Box>
    );
};

export default ContextualSettingsPanel;
import React, { useEffect, useRef, useState } from 'react';
import {
    Box,
    Typography,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    TextField,
    FormControlLabel,
    Switch,
    Button,
    CircularProgress,
    Alert,
    SelectChangeEvent
} from '@mui/material';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import {
    fetchUserTemplates,
    setSelectedTemplateId,
    setMatchingThreshold,
    selectUserTemplates,
    selectSelectedTemplateId,
    selectMatchingThreshold,
    selectTemplateLoading,
    selectTemplateError
} from '@core/store/slices/templateSlice';
import { startTemplateMatchingTask } from '@core/store/slices/taskSlice';
import { RecognizeWithTemplateTaskRequest } from 'types/feature_recognition';

const TemplateMatchToolSettings: React.FC = () => {
    const dispatch = useAppDispatch();
    const userTemplates = useAppSelector(selectUserTemplates);
    const selectedTemplateForMatch = useAppSelector(selectSelectedTemplateId);
    const matchingThreshold = useAppSelector(selectMatchingThreshold);
    const templateMatchLoading = useAppSelector(selectTemplateLoading);
    const templateMatchError = useAppSelector(selectTemplateError);
    const { currentImage } = useAppSelector((state) => state.currentImage);
    const { selectedFolder, isFolderSelected } = useAppSelector((state) => state.imageList);

    const [taskSubmissionLoading, setTaskSubmissionLoading] = useState<boolean>(false);
    const [taskSubmissionError, setTaskSubmissionError] = useState<string | null>(null);
    const [createRectangles, setCreateRectangles] = useState<boolean>(true);
    const [createSegmentations, setCreateSegmentations] = useState<boolean>(false);
    const didFetchRef = useRef(false);

    useEffect(() => {
        if (didFetchRef.current) return;
        didFetchRef.current = true;
        dispatch(fetchUserTemplates());
    }, [dispatch]);

    const handleSelectedTemplateChange = (event: SelectChangeEvent<string>) => {
        dispatch(setSelectedTemplateId(event.target.value || null));
    };

    const handleThresholdChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const val = parseFloat(event.target.value);
        if (!isNaN(val) && val >= 0 && val <= 1) {
            dispatch(setMatchingThreshold(val));
        } else if (event.target.value === '') {
            dispatch(setMatchingThreshold(0));
        }
    };

    const handleRunTemplateMatch = async (target: 'image' | 'folder') => {
        if (!selectedTemplateForMatch) {
            setTaskSubmissionError('Please select a template.');
            return;
        }
        if (!currentImage?.id && target === 'image') {
            setTaskSubmissionError('No image selected to match on.');
            return;
        }
        if (!isFolderSelected && target === 'folder' && !selectedFolder) {
            setTaskSubmissionError('No folder selected to match on.');
            return;
        }
        if (!createRectangles && !createSegmentations) {
            setTaskSubmissionError('Please select at least one output option (rectangles or segmentations).');
            return;
        }

        setTaskSubmissionError(null);
        setTaskSubmissionLoading(true);

        const taskPayload: RecognizeWithTemplateTaskRequest = {
            template_match_params: {
                template_id: selectedTemplateForMatch,
                matching_threshold: matchingThreshold,
                create_rectangles: createRectangles,
                create_segmentations: createSegmentations,
            },
            target_image_id: target === 'image' ? currentImage?.id : undefined,
            target_folder_path: target === 'folder' ? selectedFolder : undefined,
        };

        try {
            await dispatch(startTemplateMatchingTask(taskPayload)).unwrap();
        } catch (error: any) {
            const errorMessage = typeof error === 'string' ? error : (error?.message || 'An unexpected error occurred while starting the task.');
            setTaskSubmissionError(errorMessage);
        } finally {
            setTaskSubmissionLoading(false);
        }
    };

    return (
        <Box sx={{ mx: 2, mb: 2, backgroundColor: 'transparent' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold', py: 1.5, borderBottom: 1, borderColor: 'divider', mb: 2 }}>
                Template Matching Settings
            </Typography>

            {templateMatchLoading && userTemplates.length === 0 && <CircularProgress sx={{ display: 'block', margin: '20px auto' }} />}
            {templateMatchError && <Alert severity="error" sx={{ mt: 2, mb: 2 }}>{templateMatchError}</Alert>}
            {taskSubmissionError && <Alert severity="error" sx={{ mt: 2, mb: 2 }}>{taskSubmissionError}</Alert>}

            {!templateMatchLoading && userTemplates.length === 0 && !templateMatchError && (
                <Alert severity="info" sx={{ mt: 2, mb: 2 }}>No templates found. Please define some first using the Rectangle tool or check the Template Bank.</Alert>
            )}

            {userTemplates.length > 0 && (
                <FormControl fullWidth sx={{ mt: 2, mb: 2 }} size="small" disabled={templateMatchLoading || taskSubmissionLoading}>
                    <InputLabel id="select-template-match-label">Select Template</InputLabel>
                    <Select
                        labelId="select-template-match-label"
                        value={selectedTemplateForMatch || ''}
                        label="Select Template"
                        onChange={handleSelectedTemplateChange}
                    >
                        <MenuItem value="" disabled><em>Select a template</em></MenuItem>
                        {userTemplates.map((template) => (
                            <MenuItem key={template.id} value={template.id}>
                                {template.name}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            <TextField
                label="Matching Threshold"
                type="number"
                fullWidth
                value={matchingThreshold}
                onChange={handleThresholdChange}
                inputProps={{ min: 0, max: 1, step: 0.05 }}
                size="small"
                sx={{ mb: 2 }}
                disabled={templateMatchLoading || taskSubmissionLoading || userTemplates.length === 0}
            />

            <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 'medium' }}>Output Options:</Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <FormControlLabel
                        control={
                            <Switch
                                checked={createRectangles}
                                onChange={(e) => setCreateRectangles(e.target.checked)}
                                disabled={templateMatchLoading || taskSubmissionLoading || userTemplates.length === 0}
                            />
                        }
                        label="Create Rectangle Measurements"
                        sx={{ ml: 0 }}
                    />
                    <FormControlLabel
                        control={
                            <Switch
                                checked={createSegmentations}
                                onChange={(e) => setCreateSegmentations(e.target.checked)}
                                disabled={templateMatchLoading || taskSubmissionLoading || userTemplates.length === 0}
                            />
                        }
                        label="Create Polygon Segmentations (AI)"
                        sx={{ ml: 0 }}
                    />
                </Box>
                {createSegmentations && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, lineHeight: 1.4 }}>
                        Uses AI to generate precise polygon outlines around matched objects.
                    </Typography>
                )}
            </Box>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Button
                    variant="contained"
                    onClick={() => handleRunTemplateMatch('image')}
                    disabled={taskSubmissionLoading || !selectedTemplateForMatch || !currentImage?.id || (!createRectangles && !createSegmentations)}
                    fullWidth
                >
                    {taskSubmissionLoading ? 'Starting Task...' : 'Match on Current Image'}
                </Button>
                <Button
                    variant="outlined"
                    onClick={() => handleRunTemplateMatch('folder')}
                    disabled={taskSubmissionLoading || !selectedTemplateForMatch || !isFolderSelected || (!createRectangles && !createSegmentations)}
                    fullWidth
                >
                    {taskSubmissionLoading ? 'Starting Task...' : 'Match on Current Folder'}
                </Button>
            </Box>
        </Box>
    );
};

export default TemplateMatchToolSettings;
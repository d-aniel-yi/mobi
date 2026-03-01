import React, { useState, useCallback } from 'react';
import { Box, Typography, Slider, Select, MenuItem, FormControl, InputLabel, SelectChangeEvent, TextField } from '@mui/material';
import ShowChartIcon from '@mui/icons-material/ShowChart'; // Example Icon for edges
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { startBatchTask } from '@core/store/slices/taskSlice';
import { TaskCreateRequest, apiGetEdgePreview } from '@services/api'; // Assuming apiGetEdgePreview exists
import BaseImageProcessingPanel, { setProcessingSuccess } from './BaseImageProcessingPanel';

type EdgeMethod = 'canny' | 'sobel' | 'laplacian';

const EdgeFilterPanel: React.FC = () => {
  const dispatch = useAppDispatch();
  const currentImage = useAppSelector(state => state.currentImage.currentImage);
  const { selectedFolder, isFolderSelected, images } = useAppSelector(state => state.imageList);
  const { loading } = useAppSelector(state => state.app);
  
  const [method, setMethod] = useState<EdgeMethod>('canny');
  const [threshold1, setThreshold1] = useState<number>(50); // Default Canny lower threshold
  const [threshold2, setThreshold2] = useState<number>(150); // Default Canny upper threshold
  const [success, setSuccess] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleReset = () => {
    setMethod('canny');
    setThreshold1(50);
    setThreshold2(150);
    setSuccess(null);
  };

  const getEdgePreview = useCallback(async (imageId: string, params: Record<string, any>): Promise<string | null> => {
    try {
      const response = await apiGetEdgePreview(imageId, {
        method: params.method,
        threshold1: params.threshold1,
        threshold2: params.threshold2
        // Potentially add preview width/height here if needed by backend
      });
      if (response.success && response.data?.preview_image) {
        return response.data.preview_image;
      }
      console.error('Failed to get edge preview:', response.error);
      return null;
    } catch (error) {
      console.error('Error fetching edge preview:', error);
      return null;
    }
  }, []);

  const handleApplyEdges = async () => {
    setIsProcessing(true);
    setSuccess(null);
    const edgeParams: {
      method: EdgeMethod;
      threshold1?: number;
      threshold2?: number;
    } = {
      method: method
    };
    if (method === 'canny') {
      edgeParams.threshold1 = threshold1;
      edgeParams.threshold2 = threshold2;
    }
    let imageIdsToProcess: string[] = [];
    try {
      if (isFolderSelected && selectedFolder) {
        const imagesInFolder = images.filter(img => {
          if (!img.relative_path) return false;
          return img.relative_path === selectedFolder || 
                 img.relative_path.startsWith(selectedFolder + '/');
        });
        imageIdsToProcess = imagesInFolder.map(img => img.id);
      } else if (currentImage?.id) {
        imageIdsToProcess = [currentImage.id];
      } else {
        setProcessingSuccess(setSuccess, false, 'No folder or image selected.', 0);
        setIsProcessing(false);
        return;
      }
      if (imageIdsToProcess.length === 0) {
        setProcessingSuccess(setSuccess, false, 'No images found to process.', 0);
        setIsProcessing(false);
        return;
      }
      const taskPayload: TaskCreateRequest = {
        task_type: "edges",
        image_ids: imageIdsToProcess,
        params: edgeParams // Pass method and thresholds
      };
      const resultAction = await dispatch(startBatchTask(taskPayload));
      if (startBatchTask.fulfilled.match(resultAction)) {
        setProcessingSuccess(setSuccess, true, `Edge filtering task started for ${imageIdsToProcess.length} image(s). Check task list.`, imageIdsToProcess.length);
      } else {
        const errorMsg = resultAction.payload as string || 'Failed to start edge Filter task.';
        setProcessingSuccess(setSuccess, false, errorMsg, 0);
      }
    } catch (error) {
      console.error('[EdgeFilterPanel] Error caught:', error);
      setProcessingSuccess(setSuccess, false, 'An error occurred during edge Filter.', 0);
    } finally {
      setIsProcessing(false);
    }
  };

  const previewParams = {
    method: method,
    threshold1: threshold1,
    threshold2: threshold2
  };

  const renderControlsSection = () => <Box sx={{
    mt: 2,
    width: '100%'
  }}>
        <FormControl fullWidth sx={{
      mb: 2
    }}>
            <InputLabel id="edge-method-label">Method</InputLabel>
            <Select<EdgeMethod> labelId="edge-method-label" value={method} label="Method" onChange={(e: SelectChangeEvent<EdgeMethod>) => setMethod(e.target.value as EdgeMethod)} disabled={isProcessing || loading}>
              <MenuItem value="canny">Canny</MenuItem>
              <MenuItem value="sobel">Sobel</MenuItem>
              <MenuItem value="laplacian">Laplacian</MenuItem>
            </Select>
        </FormControl>

        {method === 'canny' && <Box sx={{
      mt: 2
    }}>
                <Typography gutterBottom>Canny Thresholds</Typography>
                <Slider value={[threshold1, threshold2]} onChange={(_, newValue) => {
        const [newT1, newT2] = newValue as number[];
        setThreshold1(newT1);
        setThreshold2(newT2);
      }} min={0} max={255} valueLabelDisplay="auto" disabled={isProcessing || loading} sx={{
        mb: 1
      }} />
                 <Box sx={{
        display: 'flex',
        justifyContent: 'space-between'
      }}>
                    <Typography variant="caption">Low: {threshold1}</Typography>
                    <Typography variant="caption">High: {threshold2}</Typography>
                </Box>
            </Box>}

        {/* Add info text based on method? */}
        <Typography variant="caption" display="block" sx={{
      mt: 1
    }}>
            {method === 'canny' && 'Lower threshold identifies weak edges, higher threshold connects strong edges.'}
            {method === 'sobel' && 'Detects edge intensity using gradients (sensitive to noise).'}
            {method === 'laplacian' && 'Detects sharp changes (very sensitive to noise).'}
        </Typography>
    </Box>;

  return <BaseImageProcessingPanel title="Edge Filter" actionIcon={<ShowChartIcon />} actionButtonText={isFolderSelected ? 'Process Folder (Async)' : 'Apply to Image'} onApply={handleApplyEdges} onReset={handleReset} controlsSection={renderControlsSection()} isProcessing={isProcessing || loading} previewType="edges" previewParams={previewParams} getPreviewImage={getEdgePreview} />;
};

export default EdgeFilterPanel;
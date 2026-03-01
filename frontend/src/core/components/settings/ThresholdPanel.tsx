import React, { useState, useEffect } from 'react';
import { Box, Slider, Typography, Select, MenuItem, FormControl, InputLabel, SelectChangeEvent } from '@mui/material';
import TuneIcon from '@mui/icons-material/Tune';
import BaseImageProcessingPanel, { setProcessingSuccess } from './BaseImageProcessingPanel';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { apiGetThresholdPreview } from '@services/api';
import { startBatchTask } from '@core/store/slices/taskSlice';

interface ThresholdPanelProps {
  onClose?: () => void;
}

const ThresholdPanel: React.FC<ThresholdPanelProps> = ({
  onClose
}) => {
  const dispatch = useAppDispatch();
  const currentImage = useAppSelector(state => state.currentImage.currentImage);
  const { isFolderSelected, images, selectedFolder } = useAppSelector(state => state.imageList);

  // State for threshold settings
  const [thresholdValue, setThresholdValue] = useState<number>(127);
  const [maxValue, setMaxValue] = useState<number>(255);
  const [thresholdType, setThresholdType] = useState<number>(0);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [success, setSuccess] = useState<string | null>(null);

  // Map threshold type number to string for display
  const thresholdTypeToString = (type: number): string => {
    const types = ['Binary', 'Binary Inverse', 'Truncated', 'To Zero', 'To Zero Inverse'];
    return types[type] || 'Unknown';
  };

  // Map threshold type from Enum to OpenCV constant
  const thresholdTypeToEnum = (type: number): 'binary' | 'binary_inv' | 'otsu' => {
    switch (type) {
      case 1:
        return 'binary_inv';
      // In this simplified example, we're only supporting binary and binary_inv
      // Otsu would need additional handling
      default:
        return 'binary';
    }
  };

  // Function to get preview image from backend
  const getThresholdPreview = async (imageId: string, params: Record<string, any>): Promise<string | null> => {
    try {
      const response = await apiGetThresholdPreview(imageId, {
        threshold_value: params.threshold_value,
        max_value: params.max_value,
        threshold_type: params.threshold_type
      });
      if (response.success && response.data?.preview_image) {
        return response.data.preview_image;
      }
      return null;
    } catch (error) {
      console.error('Error fetching threshold preview:', error);
      return null;
    }
  };

  // Reset controls to defaults
  const handleReset = () => {
    setThresholdValue(127);
    setMaxValue(255);
    setThresholdType(0);
  };

  // Handle threshold process for single image or folder
  const handleApplyThreshold = async () => {
    setIsProcessing(true);
    setSuccess(null);
    try {
      if (isFolderSelected) {
        // Get image IDs in selected folder
        const folderImages = images.filter(img => {
          if (!img.relative_path || !selectedFolder) return false;

          // Normalize paths
          const imgPath = img.relative_path.endsWith('/') ? img.relative_path : img.relative_path + '/';
          const folderPath = selectedFolder.endsWith('/') ? selectedFolder : selectedFolder + '/';
          return img.relative_path === selectedFolder || imgPath.startsWith(folderPath);
        });
        if (folderImages.length === 0) {
          throw new Error('No images found in the selected folder');
        }

        // Use the new task system via startBatchTask instead of direct processing
        const taskPayload = {
          task_type: 'threshold',
          // Use 'threshold' as the task type
          image_ids: folderImages.map(img => img.id),
          params: {
            threshold_value: thresholdValue,
            max_value: maxValue,
            threshold_type: thresholdTypeToEnum(thresholdType)
          }
        };

        // Dispatch the task

        const resultAction = await dispatch(startBatchTask(taskPayload));
        if (startBatchTask.fulfilled.match(resultAction)) {
          setProcessingSuccess(setSuccess, true, "Threshold task started. Check Tasks panel for progress.");
        } else {
          throw new Error('Failed to start threshold task');
        }
      } else if (currentImage?.id) {
        // Use startBatchTask for single image as well
        const taskPayload = {
          task_type: 'threshold', // Task type for backend
          image_ids: [currentImage.id],
          params: {
            threshold_value: thresholdValue,
            max_value: maxValue,
            threshold_type: thresholdTypeToEnum(thresholdType)
          }
        };

        // Dispatch the task
        const resultAction = await dispatch(startBatchTask(taskPayload));
        if (startBatchTask.fulfilled.match(resultAction)) {
          // Update UI to indicate task submission success
          setProcessingSuccess(setSuccess, true,
          `Threshold task started for image. Check task list for progress.`,
            1 // Count is 1 for single image
          );
        } else {
          // If the task submission failed
          const errorMsg = resultAction.payload as string || 'Failed to start threshold task for image.';
          setProcessingSuccess(setSuccess, false, errorMsg, 0);
        }
      } else {
        throw new Error('No image selected');
      }
    } catch (error) {
      console.error('Error applying threshold:', error);
      throw error;
    } finally {
      setIsProcessing(false);
    }
  };

  // Preview parameters for backend preview
  const previewParams = {
    threshold_value: thresholdValue,
    max_value: maxValue,
    threshold_type: thresholdType
  };
  return <BaseImageProcessingPanel title="Image Threshold" actionIcon={<TuneIcon />} onApply={handleApplyThreshold} onReset={handleReset} isProcessing={isProcessing}
  // New preview props
  previewType="threshold" previewParams={previewParams} getPreviewImage={getThresholdPreview} controlsSection={<Box sx={{
    mt: 2
  }}>
          <Typography variant="body2" gutterBottom>
            Threshold Value: {thresholdValue}
          </Typography>
          <Slider value={thresholdValue} onChange={(_, value) => setThresholdValue(value as number)} min={0} max={255} step={1} valueLabelDisplay="auto" size="small" />
          
          <Typography variant="body2" gutterBottom sx={{
      mt: 2
    }}>
            Max Value: {maxValue}
          </Typography>
          <Slider value={maxValue} onChange={(_, value) => setMaxValue(value as number)} min={0} max={255} step={1} valueLabelDisplay="auto" size="small" />
          
          <FormControl fullWidth sx={{
      mt: 2
    }}>
            <InputLabel id="threshold-type-label">Threshold Type</InputLabel>
            <Select labelId="threshold-type-label" id="threshold-type" value={thresholdType.toString()} label="Threshold Type" onChange={(e: SelectChangeEvent) => setThresholdType(parseInt(e.target.value, 10))} size="small">
              <MenuItem value="0">Binary</MenuItem>
              <MenuItem value="1">Binary Inverse</MenuItem>
              <MenuItem value="2">Truncated</MenuItem>
              <MenuItem value="3">To Zero</MenuItem>
              <MenuItem value="4">To Zero Inverse</MenuItem>
            </Select>
            <Typography variant="caption" sx={{
        mt: 0.5
      }}>
              Current: {thresholdTypeToString(thresholdType)}
            </Typography>
          </FormControl>
        </Box>} />;
};
export default ThresholdPanel;
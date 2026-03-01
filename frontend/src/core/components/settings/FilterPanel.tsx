import React, { useState, useCallback } from 'react';
import { Box, Typography, Slider, Select, MenuItem, FormControl, InputLabel, SelectChangeEvent } from '@mui/material';
import FilterListIcon from '@mui/icons-material/FilterList'; // Example Icon
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { startBatchTask } from '@core/store/slices/taskSlice';
import { TaskCreateRequest, apiGetFilterPreview } from '@services/api'; // Need to add apiGetFilterPreview
import BaseImageProcessingPanel, { setProcessingSuccess } from './BaseImageProcessingPanel';

type FilterType = 'blur' | 'gaussian' | 'median';

const FilterPanel: React.FC = () => {
  const dispatch = useAppDispatch();
  const currentImage = useAppSelector(state => state.currentImage.currentImage);
  const { selectedFolder, isFolderSelected, images } = useAppSelector(state => state.imageList);
  const { loading } = useAppSelector(state => state.app); // Consider using task loading state?

  const [filterType, setFilterType] = useState<FilterType>('blur');
  const [kernelSize, setKernelSize] = useState<number>(3); // Default kernel size
  const [success, setSuccess] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Ensure kernel size is odd for Gaussian and Median filters
  const handleKernelChange = (event: Event, newValue: number | number[]) => {
    let newKernel = newValue as number;
    if ((filterType === 'gaussian' || filterType === 'median') && newKernel % 2 === 0) {
      newKernel += 1; // Make it odd
    }
    // Ensure kernel is at least 1 (or 3 for gaussian/median?)
    newKernel = Math.max(1, newKernel);
    // Limit max kernel size (e.g., 31)
    newKernel = Math.min(31, newKernel);
    setKernelSize(newKernel);
  };
  const handleFilterTypeChange = (event: SelectChangeEvent<FilterType>) => {
    const newType = event.target.value as FilterType;
    setFilterType(newType);
    // Reset kernel size or adjust if needed when type changes
    let currentKernel = kernelSize;
    if ((newType === 'gaussian' || newType === 'median') && currentKernel % 2 === 0) {
      currentKernel = Math.max(1, currentKernel - 1); // Ensure it's odd, minimum 1
    }
    // Reset to a sensible default if switching type causes invalid kernel
    if (newType === 'blur' && currentKernel < 1) currentKernel = 3;
    if ((newType === 'gaussian' || newType === 'median') && currentKernel < 3) currentKernel = 3; // Gaussian/Median often start at 3

    setKernelSize(currentKernel);
  };
  const handleReset = () => {
    setFilterType('blur');
    setKernelSize(3);
    setSuccess(null);
  };
  const getFilterPreview = useCallback(async (imageId: string, params: Record<string, any>): Promise<string | null> => {
    try {
      // We need to create apiGetFilterPreview in services/api.ts
      const response = await apiGetFilterPreview(imageId, {
        filter_type: params.filter_type,
        kernel_size: params.kernel_size
        // Potentially add preview width/height here if needed by backend
      });
      if (response.success && response.data?.preview_image) {
        return response.data.preview_image;
      }
      console.error('Failed to get filter preview:', response.error);
      return null;
    } catch (error) {
      console.error('Error fetching filter preview:', error);
      return null;
    }
  }, []); // Dependencies if needed

  const handleApplyFilter = async () => {
    setIsProcessing(true);
    setSuccess(null);
    const filterParams = {
      filter_type: filterType,
      kernel_size: kernelSize
    };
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
        task_type: "filter",
        image_ids: imageIdsToProcess,
        params: filterParams
      };
      const resultAction = await dispatch(startBatchTask(taskPayload));
      if (startBatchTask.fulfilled.match(resultAction)) {
        setProcessingSuccess(setSuccess, true, `Filter task started for ${imageIdsToProcess.length} image(s). Check task list.`, imageIdsToProcess.length);
      } else {
        console.error("[FilterPanel] startBatchTask rejected:", resultAction);
        const errorMsg = resultAction.payload as string || 'Failed to start filter task.';
        setProcessingSuccess(setSuccess, false, errorMsg, 0);
      }
    } catch (error) {
      console.error('[FilterPanel] Error caught in handleApplyFilter:', error);
      setProcessingSuccess(setSuccess, false, 'An error occurred during filter processing.', 0);
    } finally {
      setIsProcessing(false);
    }
  };
  const previewParams = {
    filter_type: filterType,
    kernel_size: kernelSize
  };
  const renderControlsSection = () => <Box sx={{
    mt: 2,
    width: '100%'
  }}>
        <FormControl fullWidth sx={{
      mb: 2
    }}>
            <InputLabel id="filter-type-label">Filter Type</InputLabel>
            <Select labelId="filter-type-label" value={filterType} label="Filter Type" onChange={handleFilterTypeChange} disabled={isProcessing || loading}>
              <MenuItem value="blur">Blur (Average)</MenuItem>
              <MenuItem value="gaussian">Gaussian Blur</MenuItem>
              <MenuItem value="median">Median Filter</MenuItem>
            </Select>
        </FormControl>

         <Typography gutterBottom>
            Kernel Size: {kernelSize} {filterType === 'gaussian' || filterType === 'median' ? '(odd)' : ''}
         </Typography>
         <Slider value={kernelSize} onChange={handleKernelChange} step={filterType === 'gaussian' || filterType === 'median' ? 2 : 1} // Step by 2 for odd numbers
    min={filterType === 'gaussian' || filterType === 'median' ? 3 : 1} // Min 3 for gaussian/median
    max={31} // Example max
    valueLabelDisplay="auto" disabled={isProcessing || loading} />
          <Typography variant="caption" display="block" gutterBottom>
              {filterType === 'blur' && 'Larger values increase blur intensity.'}
              {filterType === 'gaussian' && 'Larger odd values increase blur intensity (smooth).'}
              {filterType === 'median' && 'Larger odd values increase noise removal (salt & pepper).'}
          </Typography>
    </Box>;
  return <BaseImageProcessingPanel title="Apply Filter" actionIcon={<FilterListIcon />} actionButtonText={isFolderSelected ? 'Process Folder (Async)' : 'Apply to Image'} onApply={handleApplyFilter} onReset={handleReset} controlsSection={renderControlsSection()} isProcessing={isProcessing || loading} previewType="filter" previewParams={previewParams} getPreviewImage={getFilterPreview} />;
};
export default FilterPanel;
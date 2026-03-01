import React, { useState, useMemo, useContext } from 'react';
import { Box, Typography, TextField, Button, Alert, CircularProgress } from '@mui/material';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { startBatchTask } from '@core/store/slices/taskSlice';
import { TaskCreateRequest } from '@services/api';
import { CropToolContext, CropParams } from '@core/context/CropToolContext';

const CropContextPanel: React.FC = () => {
  const dispatch = useAppDispatch();
  const { cropParams, setCropParams, imageSizeForCrop } = useContext(CropToolContext);

  const currentImage = useAppSelector(state => state.currentImage.currentImage);
  const { isFolderSelected, selectedFolder, images: allImages } = useAppSelector(state => state.imageList);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const folderImages = useMemo(() => {
    if (!isFolderSelected || !selectedFolder) {
      return [];
    }
    if (selectedFolder === '') {
      return allImages.filter(img => 
        img.relative_path === null || 
        img.relative_path === '' || 
        (img.relative_path !== undefined && !img.relative_path.includes('/'))
      );
    }
    return allImages.filter(img => {
        if (!img.relative_path) return false;
        return img.relative_path === selectedFolder || 
               img.relative_path.startsWith(selectedFolder + '/');
    });
  }, [allImages, selectedFolder, isFolderSelected]);

  const folderImageCount = folderImages.length;

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    const numValue = parseInt(value, 10);
    
    const currentParams = cropParams || { x: 0, y: 0, width: 1, height: 1 };
    let newValue = isNaN(numValue) ? 0 : numValue;

    if (name === 'x' || name === 'y') {
      newValue = Math.max(0, newValue);
    } else if (name === 'width' || name === 'height') {
      newValue = Math.max(1, newValue);
    }

    const updatedParams: CropParams = {
      ...currentParams,
      [name]: newValue,
    };

    if (imageSizeForCrop) {
      if (updatedParams.x + updatedParams.width > imageSizeForCrop.width) {
        if (name === 'x') {
          updatedParams.x = imageSizeForCrop.width - updatedParams.width;
        } else if (name === 'width') {
          updatedParams.width = imageSizeForCrop.width - updatedParams.x;
        }
      }
      if (updatedParams.y + updatedParams.height > imageSizeForCrop.height) {
         if (name === 'y') {
          updatedParams.y = imageSizeForCrop.height - updatedParams.height;
        } else if (name === 'height') {
          updatedParams.height = imageSizeForCrop.height - updatedParams.y;
        }
      }
      updatedParams.x = Math.max(0, updatedParams.x);
      updatedParams.y = Math.max(0, updatedParams.y);
      updatedParams.width = Math.max(1, updatedParams.width);
      updatedParams.height = Math.max(1, updatedParams.height);
    }

    setCropParams(updatedParams);
    setError(null);
  };

  const handleApply = async () => {
    if ((!isFolderSelected && !currentImage) || (currentImage && !cropParams)) {
        setError("No target selected or crop area defined. Select an image or folder and define crop parameters.");
        return;
    }
    if (isFolderSelected && !currentImage && !cropParams) {
        setError("Please enter crop dimensions before applying to the folder.");
        return;
    }

    const finalParams = cropParams; 

    if (!finalParams || finalParams.width <= 0 || finalParams.height <= 0 || finalParams.x < 0 || finalParams.y < 0) {
       setError("Invalid crop dimensions detected. Width/Height must be > 0, X/Y must be >= 0.");
       return;
    }
    if (currentImage && imageSizeForCrop && (finalParams.x + finalParams.width > imageSizeForCrop.width || finalParams.y + finalParams.height > imageSizeForCrop.height)) {
       setError("Crop area exceeds the current image boundaries.");
       return;
    }

    let targetImageIds: string[] = [];

    if (isFolderSelected) {
        targetImageIds = folderImages.map(img => img.id); 
        if (targetImageIds.length === 0) {
            setError(`No images found in folder: ${selectedFolder?.split('/').pop() || 'Root'}`); 
            return;
        }
        console.log(`Applying crop to folder: ${selectedFolder} with ${targetImageIds.length} images.`);
    } else if (currentImage) {
        targetImageIds = [currentImage.id];
        console.log(`Applying crop to single image: ${currentImage.id}`);
    } else {
        setError("Could not determine target images.");
        return;
    }

    if (targetImageIds.length === 0) {
        setError("Could not determine target images.");
        return;
    }

    setLoading(true);
    setError(null);

    const taskData: TaskCreateRequest = {
      task_type: 'crop', 
      image_ids: targetImageIds,
      params: { 
        x: Math.floor(finalParams.x),
        y: Math.floor(finalParams.y),
        width: Math.floor(finalParams.width),
        height: Math.floor(finalParams.height)
       } 
    };

    try {
      await dispatch(startBatchTask(taskData)).unwrap(); 
    } catch (err: any) {
      console.error("Failed to start crop task:", err);
      const message = typeof err === 'string' ? err : (err?.message || 'Failed to start crop task. Check console for details.');
      setError(message); 
    } finally {
      setLoading(false);
    }
  };

  const isDisabled = loading || 
                     (!isFolderSelected && !currentImage) || 
                     !!(currentImage && !cropParams);

  const displayX = cropParams?.x ?? 0;
  const displayY = cropParams?.y ?? 0;
  const displayWidth = cropParams?.width ?? 0;
  const displayHeight = cropParams?.height ?? 0;

  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="subtitle1" gutterBottom>Crop Settings</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      
      <TextField
        label="X (top-left corner)"
        name="x"
        type="number"
        value={displayX}
        onChange={handleInputChange}
        fullWidth
        margin="normal"
        size="small"
        disabled={isDisabled}
        InputProps={{ inputProps: { min: 0 } }} 
      />
      <TextField
        label="Y (top-left corner)"
        name="y"
        type="number"
        value={displayY}
        onChange={handleInputChange}
        fullWidth
        margin="normal"
        size="small"
        disabled={isDisabled}
        InputProps={{ inputProps: { min: 0 } }} 
      />
      <TextField
        label="Width"
        name="width"
        type="number"
        value={displayWidth}
        onChange={handleInputChange}
        fullWidth
        margin="normal"
        size="small"
        disabled={isDisabled}
        InputProps={{ inputProps: { min: 1 } }} 
      />
      <TextField
        label="Height"
        name="height"
        type="number"
        value={displayHeight}
        onChange={handleInputChange}
        fullWidth
        margin="normal"
        size="small"
        disabled={isDisabled}
        InputProps={{ inputProps: { min: 1 } }} 
      />
      
      <Button
        variant="contained"
        onClick={handleApply}
        disabled={isDisabled}
        fullWidth
        sx={{ mt: 2 }}
      >
        {loading ? <CircularProgress size={24} /> : 'Apply Crop'}
      </Button>
      {isFolderSelected && 
        <Typography variant="caption" display="block" sx={{ mt: 1, textAlign: 'center' }}>
            Applying to {folderImageCount} image(s) in the selected folder. Boundary checks will occur per image on the backend.
        </Typography>
      }
    </Box>
  );
};

export default CropContextPanel; 
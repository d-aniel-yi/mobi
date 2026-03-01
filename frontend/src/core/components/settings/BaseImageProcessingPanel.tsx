import React, { useState, useEffect, ReactNode, useRef } from 'react';
import { Box, Typography, Button, CircularProgress, Alert, Paper } from '@mui/material';
import RestoreIcon from '@mui/icons-material/Restore';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { restoreImage } from '@core/store/slices/currentImageSlice';
import { batchRestoreImages, fetchAllImages } from '@core/store/slices/imageListSlice';
import { setError } from '@core/store/slices/appSlice';
import debounce from 'lodash/debounce';
import styles from './BaseImageProcessingPanel.module.css';

export interface BaseImageProcessingPanelProps {
  title: string;
  actionIcon: React.ReactNode;
  actionButtonText?: string;
  onApply: () => Promise<void>;
  onReset: () => void;
  controlsSection: ReactNode;
  isProcessing?: boolean;
  // New props for backend preview
  previewType?: 'threshold' | 'filter' | 'edges' | 'detect' | 'adjust';
  previewParams?: Record<string, any>;
  getPreviewImage?: (imageId: string, params: Record<string, any>) => Promise<string | null>;
}

export const setProcessingSuccess = (setSuccess: React.Dispatch<React.SetStateAction<string | null>>, isFolderSelected: boolean, message?: string, processedCount?: number) => {
  if (isFolderSelected && processedCount !== undefined) {
    setSuccess(`Successfully processed ${processedCount} images in folder.`);
  } else {
    setSuccess(message || 'Processing completed successfully.');
  }
};

const BaseImageProcessingPanel: React.FC<BaseImageProcessingPanelProps> = ({
  title,
  actionIcon,
  actionButtonText,
  onApply,
  onReset,
  controlsSection,
  isProcessing = false,
  previewType,
  previewParams,
  getPreviewImage
}) => {
  const dispatch = useAppDispatch();
  const currentImage = useAppSelector(state => state.currentImage.currentImage);
  const { isFolderSelected, selectedFolder, images } = useAppSelector(state => state.imageList);
  const { loading, error } = useAppSelector(state => state.app);
  
  const [success, setSuccess] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewBase64, setPreviewBase64] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  // Fixed preview dimensions 
  const PREVIEW_WIDTH = 200;
  const PREVIEW_HEIGHT = 150;

  // Initialize canvas with fixed size
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (canvas) {
      canvas.width = PREVIEW_WIDTH;
      canvas.height = PREVIEW_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Clear canvas and draw placeholder background
        ctx.fillStyle = '#333';
        ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
        ctx.fillStyle = '#555';
        ctx.textAlign = 'center';
        ctx.font = '14px Arial';
        ctx.fillText('Preview', PREVIEW_WIDTH / 2, PREVIEW_HEIGHT / 2);
      }
    }
  }, []);

  // Create a debounced function for fetching preview
  const debouncedFetchPreview = useRef(debounce(async (imageId: string, params: Record<string, any>) => {
    if (!getPreviewImage) return;
    try {
      setPreviewLoading(true);
      const previewData = await getPreviewImage(imageId, params);
      if (previewData) {
        setPreviewBase64(previewData);
        setPreviewError(null);
      } else {
        setPreviewError('Failed to load preview');
      }
    } catch (err) {
      console.error('Error fetching preview:', err);
      setPreviewError('Error loading preview');
    } finally {
      setPreviewLoading(false);
    }
  }, 300)).current;

  // Update preview when parameters change
  useEffect(() => {
    if (!currentImage?.id || isFolderSelected || !getPreviewImage || !previewType || !previewParams) {
      return;
    }
    debouncedFetchPreview(currentImage.id, previewParams);
    return () => {
      debouncedFetchPreview.cancel();
    };
  }, [currentImage, isFolderSelected, previewParams, previewType, getPreviewImage, debouncedFetchPreview]);

  // Draw the preview image on canvas when it changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !previewBase64) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#333';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Load and draw the preview image
    const img = new Image();
    img.onload = () => {
      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#333';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Calculate aspect ratio to preserve
      const aspectRatio = img.width / img.height;
      let targetWidth, targetHeight;
      if (aspectRatio > PREVIEW_WIDTH / PREVIEW_HEIGHT) {
        // Width constrained
        targetWidth = PREVIEW_WIDTH;
        targetHeight = targetWidth / aspectRatio;
      } else {
        // Height constrained
        targetHeight = PREVIEW_HEIGHT;
        targetWidth = targetHeight * aspectRatio;
      }

      // Center the image in the canvas
      const offsetX = Math.floor((PREVIEW_WIDTH - targetWidth) / 2);
      const offsetY = Math.floor((PREVIEW_HEIGHT - targetHeight) / 2);

      // Draw the image
      ctx.drawImage(img, offsetX, offsetY, targetWidth, targetHeight);
    };
    img.onerror = () => {
      console.error('Failed to load preview image from base64');
      setPreviewError('Failed to display preview');
    };
    img.src = previewBase64;
  }, [previewBase64]);

  // Ensure images are loaded
  useEffect(() => {
    if (isFolderSelected && images.length === 0) {
      dispatch(fetchAllImages());
    }
  }, [dispatch, isFolderSelected, images.length]);

  // Get images in the selected folder
  const folderImages = isFolderSelected && selectedFolder ? images.filter(img => {
    if (!img.relative_path) return false;

    // Normalize paths for comparison
    const imgPath = img.relative_path.endsWith('/') ? img.relative_path : img.relative_path + '/';
    const folderPath = selectedFolder.endsWith('/') ? selectedFolder : selectedFolder + '/';
    return img.relative_path === selectedFolder || imgPath.startsWith(folderPath);
  }) : [];

  // Clear messages before processing
  const handleProcess = async () => {
    setSuccess(null);
    dispatch(setError(null));
    try {
      await onApply();
    } catch (err: any) {
      console.error(`${title} Panel: Error during processing:`, err);
      dispatch(setError(`Error: ${err.message || 'Unknown error occurred'}`));
    }
  };

  // Restore original image(s)
  const handleRestore = async () => {
    setSuccess(null);
    dispatch(setError(null));
    try {
      if (isFolderSelected && folderImages.length > 0) {
        // Batch restore
        const imageIds = folderImages.map(img => img.id);
        const resultAction = await dispatch(batchRestoreImages({
          image_ids: imageIds
        }));
        if (batchRestoreImages.fulfilled.match(resultAction)) {
          setSuccess(`Successfully restored ${resultAction.payload.processed_count} original images in folder.`);
          onReset();
        }
      } else if (currentImage?.id) {
        // Single image restore
        const resultAction = await dispatch(restoreImage(currentImage.id));
        if (restoreImage.fulfilled.match(resultAction)) {
          setSuccess('Successfully restored original image.');
          onReset();
        }
      } else {
        dispatch(setError(isFolderSelected ? 'No images in selected folder.' : 'No image selected for restoration.'));
      }
    } catch (err: any) {
      console.error(`${title} Panel: Error restoring image(s):`, err);
      dispatch(setError(`Error: ${err.message || 'Unknown error occurred'}`));
    }
  };

  // Get display target information
  const getTargetInfo = () => {
    if (isFolderSelected && selectedFolder) {
      return {
        label: 'Target Folder',
        name: `${selectedFolder.split('/').pop() || selectedFolder} (${folderImages.length} images)`
      };
    } else if (currentImage) {
      return {
        label: 'Target',
        name: currentImage.original_filename || 'Current Image'
      };
    }
    return null;
  };

  // Determine if operations should be disabled
  const isOperationDisabled = () => {
    return loading || isProcessing || (isFolderSelected ? folderImages.length === 0 : !currentImage?.id);
  };

  // Get appropriate action button text
  const getActionButtonText = () => {
    if (actionButtonText) return actionButtonText;
    if (isProcessing || loading) {
      return 'Processing...';
    }
    return isFolderSelected ? 'Apply to All' : 'Apply';
  };
  const targetInfo = getTargetInfo();
  return <Box className={styles.container}>
      <Typography variant="subtitle1" gutterBottom>
        {title}
      </Typography>
      
      {targetInfo && <Typography variant="body2" className={styles.targetInfo}>
          {targetInfo.label}: {targetInfo.name}
        </Typography>}
      
      {error && <Alert severity="error" className={styles.errorAlert}>{error}</Alert>}
      {success && <Alert severity="success" className={styles.successAlert}>{success}</Alert>}
      
      {/* Live Preview - only show for single images */}
      {getPreviewImage && !isFolderSelected && currentImage && <Box className={styles.previewContainer}>
          <Paper elevation={3} className={styles.previewPaper}>
            <Typography variant="caption" className={styles.previewTitle}>
              Live Preview
            </Typography>
            
            {previewLoading && <Box className={styles.loaderContainer}>
                <CircularProgress size={16} />
              </Box>}
            
            {previewError && <Typography variant="caption" color="error" className={styles.errorText}>
                {previewError}
              </Typography>}
            
            {/* Direct base64 image display if we have preview issues */}
            {(previewError || previewLoading) && previewBase64 && <Box 
              component="img" 
              src={previewBase64} 
              alt="Preview" 
              className={styles.previewImage} 
              sx={{ display: previewError ? 'block' : 'none' }}
              onError={e => {
                console.error('[Preview] Fallback image failed to load');
                e.currentTarget.style.display = 'none';
              }} 
            />}
            
            <canvas 
              ref={previewCanvasRef} 
              className={styles.previewCanvas}
              style={{ display: previewError ? 'none' : 'block' }}
            />
          </Paper>
        </Box>}
      
      {/* Controls section */}
      {controlsSection}
      
      {/* Action buttons */}
      <Box className={styles.buttonsContainer}>
        <Button variant="outlined" onClick={onReset} disabled={loading || isProcessing} size="small">
          Reset Controls
        </Button>
        <Button variant="outlined" color="secondary" startIcon={<RestoreIcon />} onClick={handleRestore} disabled={isOperationDisabled()} size="small">
          {isFolderSelected ? 'Restore Originals' : 'Restore Original'}
        </Button>
        <Button variant="contained" startIcon={loading || isProcessing ? <CircularProgress size={18} /> : actionIcon} onClick={handleProcess} disabled={isOperationDisabled()} size="small">
          {getActionButtonText()}
        </Button>
      </Box>
    </Box>;
};
export default BaseImageProcessingPanel;
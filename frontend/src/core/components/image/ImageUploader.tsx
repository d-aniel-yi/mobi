import React from 'react';
import { Box, Button, Typography, Paper, CircularProgress, Alert } from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
import { useImageUpload } from '@core/hooks/useImageUpload';
import styles from './ImageUploader.module.css';

const ImageUploader: React.FC = () => {
  const {
    isUploading,
    uploadProgress,
    partialError,
    getRootProps,
    getInputProps,
    getFolderInputProps,
    openFileDialog,
    openFolderDialog
  } = useImageUpload();

  return (
    <Box className={styles.container}>
      <Paper 
        {...getRootProps()} 
        className={styles.dropZone}
        sx={{
          borderColor: getRootProps().style.borderColor,
          backgroundColor: getRootProps().style.backgroundColor,
        }}
        tabIndex={0} 
        role="button" 
        aria-label="Image upload drop zone"
      >
        <input {...getInputProps()} />
        <input {...getFolderInputProps()} />
        
        {isUploading ? (
          <>
            <CircularProgress size={60} className={styles.progressIndicator} />
            <Typography variant="h6">{uploadProgress || 'Processing...'}</Typography>
            {partialError && (
              <Alert severity="warning" className={styles.errorAlert}>
                {typeof partialError === 'string' 
                  ? partialError 
                  : (() => {
                      console.error('partialError is not a string:', partialError);
                      return 'An unexpected upload error occurred.';
                    })()
                }
              </Alert>
            )}
          </>
        ) : (
          <>
            <CloudUploadIcon className={styles.uploadIcon} color="secondary" style={{ fontSize: '80px' }} />
            <Typography variant="h6" gutterBottom>
              Drag & Drop files or folders here
            </Typography>
            <Typography variant="body2" color="textSecondary" align="center">
              or click to select files or folders
            </Typography>
            <Typography variant="caption" color="textSecondary" className={styles.fileTypesCaption}>
              Supported formats: PNG, JPG, JPEG, BMP, GIF
            </Typography>
          </>
        )}
      </Paper>
      
      {/* Button container with proper spacing */}
      <Box sx={{ 
        display: 'flex', 
        gap: 2, 
        mt: 3,
        flexDirection: { xs: 'column', sm: 'row' }, // Stack on mobile, side-by-side on larger screens
        width: '100%',
        maxWidth: '400px' // Limit width for better appearance
      }}>
        <Button 
          variant="contained" 
          startIcon={<CloudUploadIcon color="inherit" />} 
          onClick={openFileDialog} 
          disabled={isUploading}
          sx={{ flex: 1 }} // Equal width buttons
        >
          Select Files
        </Button>
        
        <Button 
          variant="contained" 
          startIcon={<CreateNewFolderIcon color="inherit" />} 
          onClick={openFolderDialog} 
          disabled={isUploading}
          sx={{ flex: 1 }} // Equal width buttons
        >
          Select Folders
        </Button>
      </Box>
    </Box>
  );
};

export default ImageUploader;
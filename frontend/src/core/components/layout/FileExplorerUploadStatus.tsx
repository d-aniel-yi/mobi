import React from 'react';
import { Snackbar, Alert, Box, Typography, LinearProgress, CircularProgress, useTheme } from '@mui/material';
import { useResponsiveFileExplorer } from '@core/hooks/useResponsiveFileExplorer';

interface FileExplorerUploadStatusProps {
  isUploading: boolean;
  uploadSnackbarOpen: boolean;
  uploadProgress: string | null;
  uploadProgressPercent: number;
  partialError: string | null;
  onCloseErrorSnackbar: () => void;
  // We might not need onCloseProgressSnackbar if it auto-hides based on isUploading
}

const FileExplorerUploadStatus: React.FC<FileExplorerUploadStatusProps> = ({
  isUploading,
  uploadSnackbarOpen,
  uploadProgress,
  uploadProgressPercent,
  partialError,
  onCloseErrorSnackbar,
}) => {
  const theme = useTheme();
  
  // Phase 4: Use unified responsive hook instead of individual queries
  const { breakpoints, sizing } = useResponsiveFileExplorer();

  // Phase 4: Responsive positioning using unified responsive system
  const getSnackbarPosition = () => ({
    vertical: 'bottom' as const,
    horizontal: breakpoints.showReducedFeatures ? 'center' as const : 'left' as const,
  });

  // Phase 4: Responsive spacing using unified system
  const getSnackbarMargin = () => ({
    marginBottom: sizing.uploadStatus.margin,
    marginLeft: !breakpoints.showReducedFeatures ? 1 : 0,
    marginRight: !breakpoints.showReducedFeatures ? 1 : 0,
  });

  // Phase 4: Responsive alert styling using unified sizing
  const getAlertStyles = () => ({
    width: '100%',
    maxWidth: `${sizing.uploadStatus.maxWidth}px`,
    minWidth: `${sizing.uploadStatus.minWidth}px`,
  });

  // Phase 4: Responsive typography using unified sizing
  const getProgressTextStyles = () => ({
    fontSize: sizing.uploadStatus.fontSize,
    lineHeight: breakpoints.isVeryNarrow ? 1.2 : 1.4,
  });

  const getCaptionStyles = () => ({
    fontSize: breakpoints.isVeryNarrow ? '0.7rem' : '0.75rem',
    whiteSpace: 'nowrap' as const,
  });

  // Phase 4: Responsive progress bar using unified sizing
  const getProgressBarStyles = () => ({
    flexGrow: 1,
    height: sizing.uploadStatus.progressBarHeight,
    borderRadius: 4,
    mx: breakpoints.isVeryNarrow ? 0.5 : 1,
  });

  // Phase 4: Responsive layout using unified system
  const getProgressLayout = () => ({
    display: 'flex',
    flexDirection: 'column' as const,
    gap: breakpoints.isVeryNarrow ? 0.25 : 0.5,
  });

  const getProgressBarContainer = () => ({
    display: 'flex',
    alignItems: 'center',
    gap: breakpoints.isVeryNarrow ? 0.5 : 1,
    flexDirection: (breakpoints.isVeryNarrow && uploadProgressPercent >= 100) ? 'column' as const : 'row' as const,
  });

  return (
    <>
      {/* Upload Progress Snackbar - Phase 4: Enhanced with unified responsive system */}
      <Snackbar
        open={uploadSnackbarOpen && isUploading}
        anchorOrigin={getSnackbarPosition()}
        sx={getSnackbarMargin()}
      >
        <Alert
          severity="info"
          variant="filled"
          icon={<CircularProgress size={sizing.uploadStatus.spinnerSize} color="inherit" />}
          sx={getAlertStyles()}
        >
          <Box sx={getProgressLayout()}>
            <Typography variant="body2" sx={getProgressTextStyles()}>
              {/* Phase 4: Smart text truncation using unified breakpoints */}
              {breakpoints.isVeryNarrow && uploadProgress && uploadProgress.length > 25
                ? `${uploadProgress.substring(0, 22)}...`
                : uploadProgress || 'Uploading files...'
              }
            </Typography>
            <Box sx={getProgressBarContainer()}>
              <LinearProgress
                variant="determinate"
                value={uploadProgressPercent}
                sx={getProgressBarStyles()}
              />
              <Typography variant="caption" sx={getCaptionStyles()}>
                {uploadProgressPercent}%
              </Typography>
            </Box>
          </Box>
        </Alert>
      </Snackbar>

      {/* Error Snackbar - Phase 4: Enhanced with unified responsive system */}
      <Snackbar
        open={!!partialError}
        autoHideDuration={6000}
        onClose={onCloseErrorSnackbar}
        anchorOrigin={getSnackbarPosition()}
        sx={{
          ...getSnackbarMargin(),
          // Adjust positioning when both snackbars might be visible
          marginBottom: (uploadSnackbarOpen && isUploading) 
            ? (breakpoints.showReducedFeatures ? 9 : 10) 
            : sizing.uploadStatus.margin,
        }}
      >
        <Alert 
          severity="warning" 
          onClose={onCloseErrorSnackbar}
          sx={{
            ...getAlertStyles(),
            '& .MuiAlert-message': {
              fontSize: sizing.uploadStatus.fontSize,
              lineHeight: breakpoints.isVeryNarrow ? 1.2 : 1.4,
              // Phase 4: Enhanced error message handling using unified breakpoints
              overflow: breakpoints.isVeryNarrow ? 'hidden' : 'visible',
              textOverflow: breakpoints.isVeryNarrow ? 'ellipsis' : 'clip',
              whiteSpace: breakpoints.isVeryNarrow ? 'nowrap' : 'normal',
            },
          }}
        >
          {/* Phase 4: Smart error text truncation using unified breakpoints */}
          {breakpoints.isVeryNarrow && partialError && partialError.length > 40
            ? `${partialError.substring(0, 37)}...`
            : partialError
          }
        </Alert>
      </Snackbar>
    </>
  );
};

export default FileExplorerUploadStatus; 
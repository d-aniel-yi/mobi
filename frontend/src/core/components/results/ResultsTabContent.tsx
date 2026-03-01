import React, { useEffect } from 'react';
import { Box, Typography, Paper, Divider, CircularProgress } from '@mui/material';
import { useAppSelector, useAppDispatch } from '@core/hooks/redux';
import { fetchImageMetadata } from '@core/store/slices/currentImageSlice';
import styles from '@core/components/results/ResultsTabContent.module.css';

const ResultsTabContent: React.FC = () => {
  const dispatch = useAppDispatch();
  const { currentImage, metadata, isFetchingMetadata } = useAppSelector(state => state.currentImage);

  useEffect(() => {
    if (currentImage) {
      dispatch(fetchImageMetadata(currentImage.id));
    }
  }, [currentImage, dispatch]);

  const tiltCorrectionIsOnItem = metadata.find(item => item.key === 'EBeam_TiltCorrectionIsOn');
  const tiltCorrectionAngleRadItem = metadata.find(item => item.key === 'EBeam_TiltCorrectionAngle');
  
  const tiltCorrectionIsOn = tiltCorrectionIsOnItem ? tiltCorrectionIsOnItem.value : undefined;
  const tiltCorrectionAngleRad = tiltCorrectionAngleRadItem ? tiltCorrectionAngleRadItem.value : undefined;

  const tiltCorrectionAngleDeg = tiltCorrectionAngleRad !== undefined
    ? (parseFloat(tiltCorrectionAngleRad) * 180 / Math.PI).toFixed(2)
    : null;

  const renderContent = () => {
    if (isFetchingMetadata) {
      return (
        <Box className={styles.centered}>
          <CircularProgress />
        </Box>
      );
    }

    if (!currentImage) {
      return (
        <Box className={styles.emptyState}>
          <Typography variant="body2" color="text.secondary" className={styles.emptyStateText}>
            No image selected
          </Typography>
        </Box>
      );
    }
    
    const hasTiltInfo = tiltCorrectionIsOn !== undefined || tiltCorrectionAngleDeg !== null;

    return (
      <Box>
        <Paper className={styles.paper}>
          <Typography variant="body2" color="primary.main" fontWeight="medium">
            Image Metadata
          </Typography>
          {hasTiltInfo ? (
            <>
              {tiltCorrectionIsOn !== undefined && (
                <Box className={styles.infoRow}>
                  <Typography variant="caption" color="text.secondary" className={styles.key}>Tilt Correction:</Typography>
                  <Typography variant="caption">{tiltCorrectionIsOn ? 'On' : 'Off'}</Typography>
                </Box>
              )}
              {tiltCorrectionAngleDeg !== null && (
                <Box className={styles.infoRowNoMargin}>
                  <Typography variant="caption" color="text.secondary" className={styles.key}>Tilt Angle:</Typography>
                  <Typography variant="caption">{tiltCorrectionAngleDeg}°</Typography>
                </Box>
              )}
            </>
          ) : (
            <Box className={styles.infoRow}>
              <Typography variant="caption" color="text.secondary">
                No FEI tilt metadata found for this image.
              </Typography>
            </Box>
          )}
        </Paper>
      </Box>
    );
  };

  return (
    <Box className={styles.container}>
      <Typography variant="subtitle2" gutterBottom>
        Image Details
      </Typography>
      <Divider className={styles.divider} />
      
      <Box className={styles.content}>
        {renderContent()}
      </Box>
    </Box>
  );
};

export default ResultsTabContent;
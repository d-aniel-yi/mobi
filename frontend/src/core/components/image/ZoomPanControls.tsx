import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import styles from '@core/components/image/ZoomPanControls.module.css';

interface ZoomPanControlsProps {
  scale: number;
  onZoom100: () => void;
  onResetView: () => void;
}

const ZoomPanControls: React.FC<ZoomPanControlsProps> = ({ scale, onZoom100, onResetView }) => {
  return (
    <Box className={styles.controlsContainer}>
      <Button
        onClick={onZoom100}
        size="small"
        variant="contained"
        color="primary"
        className={styles.controlButton}
      >
        100%
      </Button>
      <Button
        onClick={onResetView}
        size="small"
        variant="contained"
        color="primary"
        className={styles.controlButton}
      >
        Fit
      </Button>
      <Typography variant="caption" className={styles.percentageText}>
        {Math.round(scale * 100)}%
      </Typography>
    </Box>
  );
};

export default React.memo(ZoomPanControls); // Memoize for performance 
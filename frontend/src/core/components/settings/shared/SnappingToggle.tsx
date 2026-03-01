import React from 'react';
import { Box, Tooltip, IconButton, TextField, Typography } from '@mui/material';
import SettingsInputComponentIcon from '@mui/icons-material/SettingsInputComponent';
import { useToolContext } from '@core/components/layout/Layout';

const SnappingToggle: React.FC = () => {
  const {
    isSnappingEnabled,
    toggleSnapping,
    snapRadius,
    setSnapRadius
  } = useToolContext();
  const handleRadiusChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(event.target.value, 10);
    if (!isNaN(value)) {
      setSnapRadius(value); // Use context setter (already clamps)
    }
  };
  return <Box sx={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    mt: 2,
    gap: 2,
    flexWrap: 'wrap'
  }}>
      <Tooltip title="Toggle Point Snapping">
        <IconButton onClick={toggleSnapping} color={isSnappingEnabled ? 'primary' : 'default'} size="small">
          <SettingsInputComponentIcon />
        </IconButton>
      </Tooltip>
      <TextField label="Radius" type="number" size="small" value={snapRadius} onChange={handleRadiusChange} InputProps={{
      inputProps: {
        min: 1,
        max: 50,
        step: 1
      },
      endAdornment: <Typography variant="caption" sx={{
        ml: 0.5
      }}>px</Typography>
    }} sx={{
      width: '120px',
      flexShrink: 0
    }} />
    </Box>;
};

export default SnappingToggle;

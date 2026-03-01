import React from 'react';
import { Box, Tooltip, IconButton, Divider, Typography } from '@mui/material';
import StraightenIcon from '@mui/icons-material/Straighten';
import SquareFootIcon from '@mui/icons-material/SquareFoot';
import TimelineIcon from '@mui/icons-material/Timeline';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import OpenWithIcon from '@mui/icons-material/OpenWith';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import GestureIcon from '@mui/icons-material/Gesture';
import NavigationIcon from '@mui/icons-material/Navigation';
import PentagonOutlinedIcon from '@mui/icons-material/PentagonOutlined';
import CropSquareIcon from '@mui/icons-material/CropSquare';
import { useToolContext } from '@core/components/layout/Layout';
import styles from './ToolPanel.module.css';

interface ToolPanelProps {
  // We might not need props if using context directly
}
const ToolPanel: React.FC<ToolPanelProps> = () => {
  const {
    activeToolType,
    setActiveToolType
  } = useToolContext();
  const tools = [{
    name: 'select',
    label: 'Select/Edit',
    icon: <NavigationIcon />
  }, {
    name: 'move',
    label: 'Move/Pan',
    icon: <OpenWithIcon />
  }, {
    name: 'zoomIn',
    label: 'Zoom In',
    icon: <ZoomInIcon />
  }, {
    name: 'zoomOut',
    label: 'Zoom Out',
    icon: <ZoomOutIcon />
  }, {
    name: 'distance',
    label: 'Measure Distance',
    icon: <SquareFootIcon />
  }, {
    name: 'angle',
    label: 'Measure Angle',
    icon: <ShowChartIcon />
  }, {
    name: 'path',
    label: 'Measure Path',
    icon: <TimelineIcon />
  }, {
    name: 'polygon',
    label: 'Measure Area (Polygon)',
    icon: <PentagonOutlinedIcon />
  }, {
    name: 'rectangle',
    label: 'Measure Area (Rectangle)',
    icon: <CropSquareIcon />
  }, {
    name: 'area',
    label: 'Measure Area',
    icon: <GestureIcon />
  }, {
    name: 'calibrate',
    label: 'Calibrate',
    icon: <StraightenIcon />
  }];
  return <Box className={styles.toolPanelContainer}>
      <Typography variant="subtitle2" sx={{ fontWeight: 'bold', p: 1, borderBottom: 1, borderColor: 'divider' }}>Tools</Typography>
      <Divider className={styles.divider} />
      {tools.map(tool => <Tooltip title={tool.label} placement="right" key={tool.name} disableInteractive>
            <IconButton onClick={() => setActiveToolType(tool.name)} color={activeToolType === tool.name ? 'primary' : 'default'} size="large">
              {tool.icon}
            </IconButton>
          </Tooltip>)}
    </Box>;
};
export default ToolPanel;
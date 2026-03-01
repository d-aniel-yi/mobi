import React from 'react';
import { Box } from '@mui/material';
import { ImageMetadata } from '@app-types/image';
import { Selection } from '@app-types/measurement';

interface DebugInfo {
  clickX: number;
  clickY: number;
  canvasX: number;
  canvasY: number;
}
interface DebugInfoOverlayProps {
  currentImage: ImageMetadata | null;
  imageLoaded: boolean;
  debugInfo: DebugInfo | null;
  scale: number;
  activeSelectionType: Selection['type'];
  isDrawing: boolean;
  isDraggingPoint: boolean;
  isPanning: boolean;
}
const DebugInfoOverlay: React.FC<DebugInfoOverlayProps> = ({
  currentImage,
  imageLoaded,
  debugInfo,
  scale,
  activeSelectionType,
  isDrawing,
  isDraggingPoint,
  isPanning
}) => {
  if (!currentImage || !imageLoaded) return null;

  return <Box sx={{
    position: 'absolute',
    bottom: 8,
    right: 8,
    bgcolor: 'rgba(0,0,0,0.7)',
    color: 'white',
    p: 1,
    borderRadius: 1,
    fontSize: '0.7rem',
    fontFamily: 'monospace',
    lineHeight: 1.4,
    pointerEvents: 'none'
  }}>
      {currentImage.original_filename && <>
        {currentImage.original_filename.length > 20 ? `${currentImage.original_filename.substring(0, 20)}...` : currentImage.original_filename}
        <br />
      </>}
      Img: {currentImage.width}×{currentImage.height} | Zoom: {(scale * 100).toFixed(0)}%
      {debugInfo && <>
        <br />
        Cursor: ({debugInfo.canvasX.toFixed(0)}, {debugInfo.canvasY.toFixed(0)})px
      </>}
      <br />
      State: {isPanning ? 'Panning' : isDrawing ? 'Drawing' : isDraggingPoint ? 'Dragging' : 'Idle'} | Sel: {activeSelectionType}
    </Box>;
};
export default DebugInfoOverlay;
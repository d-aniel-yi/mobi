import React, { useState, useRef, useEffect } from 'react';
import Draggable, { DraggableEvent, DraggableData } from 'react-draggable';
import { Resizable, ResizeCallbackData } from 'react-resizable';
import 'react-resizable/css/styles.css';
import { Box, Typography, IconButton, Paper, Tooltip } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { ViewId } from '@core/components/layout/LayoutManager';
import { useTheme } from '@mui/material/styles';

const CANVAS_VIEW_ID_CONST = 'mainCanvas' as const;
type EditorViewId = ViewId | typeof CANVAS_VIEW_ID_CONST;
const SNAP_THRESHOLD = 50; // Defined here as well for local use in detection

// This interface must match the one in ImageEditorPage.tsx that populates the state
interface FloatingPanelState { 
  id: EditorViewId;
  title: string;
  content: React.ReactNode; // Will use simplified content for this test
  position: { x: number; y: number };
  size: { width: number; height: number };
  zIndex: number;
  minSize?: { width: number, height: number };
}

interface FloatingPanelItemProps {
  panel: FloatingPanelState;
  // Callbacks mostly unused in this direct div test, keep for prop consistency if ImageEditorPage expects them
  onUpdatePosition: (id: EditorViewId, position: { x: number; y: number }) => void;
  onBringToFront: (id: EditorViewId) => void;
  onCloseRequest: (id: EditorViewId) => void;
  onUpdateSize: (id: EditorViewId, size: { width: number; height: number }) => void;
  // New props for snapping
  viewportRect: { x: number, y: number, width: number, height: number } | null;
  onSnapHover: (details: { panelId: EditorViewId, edge: 'left' | 'right' | 'top' | 'bottom', relativeDropCoordinate: number } | null) => void;
  onSnapDrop: (details: { panelId: EditorViewId, edge: 'left' | 'right' | 'top' | 'bottom', relativeDropCoordinate: number }) => void;
  minSize?: { width: number, height: number };
}

const FloatingPanelItem: React.FC<FloatingPanelItemProps> = ({ 
  panel,
  onUpdatePosition,
  onBringToFront,
  onCloseRequest,
  onUpdateSize,
  viewportRect,
  onSnapHover,
  onSnapDrop,
  minSize,
}) => {
  const nodeRef = React.useRef<HTMLDivElement>(null);
  const DraggableComponent = Draggable as any;
  const [actualSize, setActualSize] = React.useState({ width: panel.size.width, height: panel.size.height });
  const lastSnapEdgeRef = useRef<{ edge: 'left' | 'right' | 'top' | 'bottom', relativeDropCoordinate: number } | null>(null); // Updated ref type
  const theme = useTheme(); // Get theme object

  useEffect(() => {
    // Synchronize actualSize if the incoming panel.size prop changes.
    // This ensures that if the parent component forces a size change (e.g., initial load, reset),
    // the local state reflects it. Live resizing is handled by setActualSize in handleLiveResize.
    setActualSize({ width: panel.size.width, height: panel.size.height });
  }, [panel.size.width, panel.size.height]); // Listen to specific properties of panel.size for clarity

  const handleResizeStart = (e: React.SyntheticEvent, data: ResizeCallbackData) => {
    e.stopPropagation(); // Prevent event from bubbling to elements underneath
  };

  const handleLiveResize = (e: React.SyntheticEvent, data: ResizeCallbackData) => {
    const newSize = { width: data.size.width, height: data.size.height };
    setActualSize(newSize);
  };

  const handleResizeStop = (e: React.SyntheticEvent, data: ResizeCallbackData) => {
    // Use actualSize which reflects the live-updated dimensions
    console.log(`[FloatingPanelItem] handleResizeStop FIRED for ${panel.id}. Using actualSize: width=${actualSize.width}, height=${actualSize.height}. (Original Resizable data: w=${data.size.width},h=${data.size.height})`);
    onUpdateSize(panel.id, { width: data.size.width, height: data.size.height });
  };

  const handleDrag = (e: DraggableEvent, data: DraggableData) => {
    if (!viewportRect) {
      if (lastSnapEdgeRef.current !== null) {
        onSnapHover(null);
        lastSnapEdgeRef.current = null;
      }
      return;
    }

    const panelRect = {
      x: data.x,
      y: data.y,
      width: actualSize.width,
      height: actualSize.height
    };

    let detectedEdge: 'left' | 'right' | 'top' | 'bottom' | null = null;
    let relativeDropCoordinate: number | null = null;

    if (panelRect.x < viewportRect.x + SNAP_THRESHOLD && panelRect.x > viewportRect.x - panelRect.width + SNAP_THRESHOLD*0.5 /* Allow deeper drag-in for activation */) {
      detectedEdge = 'left';
    } else if (panelRect.x + panelRect.width > viewportRect.x + viewportRect.width - SNAP_THRESHOLD && panelRect.x + panelRect.width < viewportRect.x + viewportRect.width + panelRect.width - SNAP_THRESHOLD*0.5) {
      detectedEdge = 'right';
    } else if (panelRect.y < viewportRect.y + SNAP_THRESHOLD && panelRect.y > viewportRect.y - panelRect.height + SNAP_THRESHOLD*0.5) {
      detectedEdge = 'top';
    } else if (panelRect.y + panelRect.height > viewportRect.y + viewportRect.height - SNAP_THRESHOLD && panelRect.y + panelRect.height < viewportRect.y + viewportRect.height + panelRect.height - SNAP_THRESHOLD*0.5) {
      detectedEdge = 'bottom';
    }

    if (detectedEdge) {
      if (detectedEdge === 'left' || detectedEdge === 'right') {
        // Use panel's current y for relative position along vertical edge
        relativeDropCoordinate = (data.y - viewportRect.y) / viewportRect.height;
      } else { // 'top' or 'bottom'
        // Use panel's current x for relative position along horizontal edge
        relativeDropCoordinate = (data.x - viewportRect.x) / viewportRect.width;
      }
      relativeDropCoordinate = Math.max(0, Math.min(1, relativeDropCoordinate)); // Clamp to [0, 1]

      if (lastSnapEdgeRef.current?.edge !== detectedEdge || lastSnapEdgeRef.current?.relativeDropCoordinate !== relativeDropCoordinate) {
        onSnapHover({ panelId: panel.id, edge: detectedEdge, relativeDropCoordinate });
        lastSnapEdgeRef.current = { edge: detectedEdge, relativeDropCoordinate };
      }
    } else {
      if (lastSnapEdgeRef.current !== null) {
        onSnapHover(null);
        lastSnapEdgeRef.current = null;
      }
    }
  };

  const handleDragStop = (e: DraggableEvent, data: DraggableData) => {
    const currentSnapInfo = lastSnapEdgeRef.current;
    onSnapHover(null); // Always clear visual preview from parent
    lastSnapEdgeRef.current = null; // Clear our ref

    if (currentSnapInfo && currentSnapInfo.relativeDropCoordinate !== null) { // Check for null explicitly
      onSnapDrop({ panelId: panel.id, edge: currentSnapInfo.edge, relativeDropCoordinate: currentSnapInfo.relativeDropCoordinate });
    } else {
      onUpdatePosition(panel.id, { x: data.x, y: data.y });
    }
  };

  return (
    <DraggableComponent 
      nodeRef={nodeRef}
      handle=".floating-panel-header-handle"
      position={panel.position} 
      onDrag={handleDrag}      // Use the new drag handler
      onStop={handleDragStop}
    >
      <div // DIV_A: Draggable's controlled div, sized by actualSize for live visual updates
        ref={nodeRef}
        style={{
          width: actualSize.width, // Use actualSize for live visual update
          height: actualSize.height, // Use actualSize for live visual update
          position: 'absolute',
          zIndex: panel.zIndex,
          boxSizing: 'border-box',
          pointerEvents: 'auto',
        }}
        onClick={() => onBringToFront(panel.id)}
      >
        <Resizable 
          width={actualSize.width} // Controlled by actualSize
          height={actualSize.height} // Controlled by actualSize
          onResizeStart={handleResizeStart} // Added event stopper
          onResize={handleLiveResize} // Changed to use the live updating handler
          onResizeStop={handleResizeStop}
          resizeHandles={['se']} 
          minConstraints={minSize ? [minSize.width, minSize.height] : [200, 150]}
          maxConstraints={[1000, 800]} // Restoring constraints
        >
          {/* DIV_B: Direct child of Resizable. Takes 100% of Resizable's allocated space. */}
          <div 
            style={{
              width: '100%', 
              height: '100%',
              overflow: 'hidden', // Good for a container that might itself be resized
              position: 'relative' // For child positioning if needed (like resize handle if it were inside)
            }}
          >
            <Paper // Actual panel content restored here
              elevation={8}
              sx={{
                width: '100%', 
                height: '100%', 
                display: 'flex',
                flexDirection: 'column',
                boxSizing: 'border-box',
                overflow: 'hidden', // Paper itself can also have overflow hidden for its content areas
                userSelect: 'none', // Prevent text selection in content during resize (applied here)
              }}
            >
              <Box 
                className="floating-panel-header-handle" 
                sx={{
                  p: 0.5,
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                  cursor: 'move',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderBottom: '1px solid rgba(0,0,0,0.12)'
                }}
              >
                <Typography 
                  variant="subtitle2" 
                  sx={{
                     pl: 1, 
                     whiteSpace: 'nowrap', 
                     overflow: 'hidden', 
                     textOverflow: 'ellipsis',
                     color: theme.palette.mode === 'light' ? '#111111' : theme.palette.primary.contrastText // Conditional color
                  }}
                >
                  {panel.title} {/* Original title */}
                </Typography>
                <Tooltip title="Hide Panel">
                  <IconButton size="small" onClick={(e) => { e.stopPropagation(); onCloseRequest(panel.id); }} sx={{ color: 'inherit' }}>
                    <CloseIcon fontSize="inherit" />
                  </IconButton>
                </Tooltip>
              </Box>
              <Box sx={{ flexGrow: 1, p: 1, overflow: 'auto' }}>
                {panel.content || <Typography variant="caption">Panel content unavailable</Typography>} {/* Original content */}
              </Box>
            </Paper>
          </div>
        </Resizable>
      </div>
    </DraggableComponent>
  );
};

export default FloatingPanelItem; 
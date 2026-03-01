import React, { useState, useRef } from 'react';
import { Box, Typography, IconButton, useTheme } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { DraggableCore, DraggableEvent, DraggableData } from 'react-draggable';
import { ViewId } from '@core/components/layout/LayoutManager'; // Assuming EditorViewId might be similar or ViewId

// If EditorViewId is defined elsewhere, import it. For now, using ViewId as a placeholder if applicable.
// For example: import { EditorViewId } from '@pages/ImageEditorPage'; // Adjust path as needed
const CANVAS_VIEW_ID_CONST = 'mainCanvas' as const;
type EditorViewId = ViewId | typeof CANVAS_VIEW_ID_CONST; // Local definition for now

interface CustomPanelHeaderProps {
  title: string;
  panelId?: EditorViewId; // Make optional
  onClose?: () => void;
  children?: React.ReactNode; // For inserting custom controls
  undockButton?: React.ReactNode; // New prop for the undock button
  isPreview?: boolean; // New optional prop
  onAttemptUndock?: (panelId: EditorViewId, initialMouseX: number, initialMouseY: number) => void; // Make optional
  onUndockInitiated?: (panelId: EditorViewId, finalMouseX: number, finalMouseY: number) => void; // Make optional
  // This ref will be connected by MosaicWindow if it's the direct child of renderToolbar
  // We don't strictly need to manage it here if MosaicWindow handles it.
  // forwardedRef?: React.Ref<HTMLDivElement>; 
}

const UNDOCK_THRESHOLD = 40; // Pixels

const CustomPanelHeader: React.FC<CustomPanelHeaderProps> = React.forwardRef<HTMLDivElement, CustomPanelHeaderProps>((
  { title, panelId, onClose, children, undockButton, isPreview, onAttemptUndock, onUndockInitiated }, 
  ref // This ref is for the outer Box, react-draggable needs its own nodeRef for the DraggableCore target if we choose that route
) => {
  const theme = useTheme();
  const [isDragging, setIsDragging] = useState(false);
  const [isBeyondThreshold, setIsBeyondThreshold] = useState(false);
  const dragStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const draggableNodeRef = useRef<HTMLDivElement>(null); // Ref for the DraggableCore target element

  const handleDragStart = (e: DraggableEvent, data: DraggableData) => {
    e.stopPropagation(); 
    e.preventDefault();
    if (panelId && onAttemptUndock) {
      onAttemptUndock(panelId, (e as MouseEvent).clientX, (e as MouseEvent).clientY); 
    }
    dragStartPos.current = { x: data.x, y: data.y };
    setIsDragging(true);
    setIsBeyondThreshold(false);
  };

  const handleDrag = (e: DraggableEvent, data: DraggableData) => {
    if (!isDragging) return;
    e.stopPropagation();
    e.preventDefault();
    const deltaX = data.x - dragStartPos.current.x;
    const deltaY = data.y - dragStartPos.current.y;
    if (Math.sqrt(deltaX * deltaX + deltaY * deltaY) > UNDOCK_THRESHOLD) {
      if (!isBeyondThreshold) {
        setIsBeyondThreshold(true);
        // Potential: Call a prop here if parent needs to know threshold is crossed mid-drag
        // console.log(`[CustomPanelHeader] Panel ${panelId} dragged beyond threshold.`);
      }
    }
  };

  const handleDragStop = (e: DraggableEvent, data: DraggableData) => {
    if (!isDragging) return;
    e.stopPropagation();
    if (isBeyondThreshold) {
      if (panelId && onUndockInitiated) {
        onUndockInitiated(panelId, (e as MouseEvent).clientX, (e as MouseEvent).clientY);
      }
    }
    setIsDragging(false);
    setIsBeyondThreshold(false);
    dragStartPos.current = { x: 0, y: 0 };
  };

  // The `ref` from forwardRef is applied to the DraggableCore component itself if it's the outermost, 
  // or to the Box if DraggableCore is inside. Here, DraggableCore wraps the Box.
  // We assign draggableNodeRef to the Box, and DraggableCore uses that via its `nodeRef` prop.

  return (
    <DraggableCore
      nodeRef={draggableNodeRef} // Important for react-draggable v4+
      onStart={handleDragStart}
      onDrag={handleDrag}
      onStop={handleDragStop}
      // handle=".custom-panel-drag-handle" // If we want a specific handle inside the header
    >
      <Box 
        ref={draggableNodeRef} // This is the element DraggableCore will track
        // className="custom-panel-drag-handle" // If using a specific handle class
        sx={{ 
            display: 'flex', 
            alignItems: 'center', 
            p: '4px 10px',
            flexShrink: 0,
            backgroundColor: theme.palette.background.paper,
            borderBottom: `1px solid ${theme.palette.divider}`,
            cursor: 'move', // Changed to 'move' for 4-pointed arrow
            userSelect: 'none',
            width: '100%',
            // Visual feedback when dragging beyond threshold could be added here (e.g., opacity)
            opacity: isDragging && isBeyondThreshold ? 0.7 : 1,
        }}
      >
        <Typography 
          variant="subtitle2" 
          sx={{ 
            fontWeight: 'bold', 
            whiteSpace: 'nowrap', 
            overflow: 'hidden', 
            textOverflow: 'ellipsis', 
            mr: 1, 
            color: theme.palette.text.primary
          }}
        >
            {title}
        </Typography>
        
        <Box sx={{ marginLeft: 'auto', display: 'flex', alignItems: 'center' }}>
          {children} {/* Render custom controls here */}
          {undockButton} {/* Render undock button before close button */}
          {onClose && !isPreview && ( // Conditionally render close button
              <IconButton 
                  size="small" 
                  onClick={(e) => {
                      e.stopPropagation();
                      onClose();
                  }} 
                  aria-label={`Close ${title}`}
                  sx={{ p: 0.5, ml: children || undockButton ? 0.5 : 0  }} // Adjust margin logic
              >
                  <CloseIcon fontSize="medium" /> {/* Slightly larger icon for clarity */}
              </IconButton>
          )}
        </Box>
      </Box>
    </DraggableCore>
  );
});

CustomPanelHeader.displayName = 'CustomPanelHeader';

export default CustomPanelHeader; 
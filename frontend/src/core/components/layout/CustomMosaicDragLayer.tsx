import React from 'react';
import { useDragLayer } from 'react-dnd';
import { Box, Paper, Typography } from '@mui/material';
import CustomPanelHeader from './CustomPanelHeader'; // Assuming it's in the same directory
import { ViewId } from './LayoutManager'; // Assuming ViewId is exported from LayoutManager
import { MosaicWindowProps } from 'react-mosaic-component'; // For item structure reference

// This will need to be aligned with how ImageEditorPage defines its view IDs
type EditorViewId = ViewId | 'mainCanvas'; 

// This mapping would ideally come from a shared source or be passed as a prop
const MOSAIC_WINDOW_TITLES_DRAG_LAYER: Record<EditorViewId, string> = {
  [ViewId.TOOL_PANEL]: 'Tools',
  [ViewId.FILE_EXPLORER]: 'File Explorer',
  [ViewId.NAVIGATOR]: 'Navigator',
  [ViewId.SETTINGS]: 'Settings',
  [ViewId.CONTENT_PANEL]: 'Output Panel',
  [ViewId.DATA_VISUALIZATION]: 'Data Visualization',
  [ViewId.EMPTY_VIEW]: 'Panel',
  mainCanvas: 'Image Editor', // Directly use 'mainCanvas' as a key
};

// This is a simplified placeholder for panel content rendering.
// In a real scenario, this would need a more robust way to get the actual panel content,
// possibly by passing down render functions or having a central registry.
const getPanelContentForDragLayer = (id: EditorViewId, item: any): React.ReactNode => {
  // The 'item' from useDragLayer for react-mosaic-component might contain
  // the original props passed to MosaicWindow or the tile id.
  // We need to inspect 'item' to see what's available.
  // For now, just a placeholder:
  if (item && item.node && typeof item.node === 'string') {
    // If item.node is the ID string
    return <Typography sx={{ p: 2 }}>Contents for {MOSAIC_WINDOW_TITLES_DRAG_LAYER[item.node as EditorViewId] || 'Unknown Panel'}</Typography>;
  }
  return <Typography sx={{ p: 2 }}>Panel Content Placeholder</Typography>;
};

const layerStyles: React.CSSProperties = {
  position: 'fixed',
  pointerEvents: 'none',
  zIndex: 10000, // High z-index to be on top
  left: 0,
  top: 0,
  width: '100%', // Will be overridden by specific item width if available
  height: '100%', // Will be overridden by specific item height if available
};

const CustomMosaicDragLayer: React.FC = () => {
  const { itemType, isDragging, item, initialOffset, currentOffset } = useDragLayer(
    (monitor) => ({
      item: monitor.getItem(),
      itemType: monitor.getItemType(),
      initialOffset: monitor.getInitialSourceClientOffset(),
      currentOffset: monitor.getSourceClientOffset(),
      isDragging: monitor.isDragging(),
    })
  );

  if (!isDragging || !currentOffset || !initialOffset) {
    return null;
  }
  
  // react-mosaic-component uses a specific item type, often related to 'mosaic'.
  // We need to confirm the exact itemType. Let's assume it's 'WINDOW' or a symbol.
  // For now, we'll log it to find out.
   console.log('[DragLayer] Item Type:', itemType, 'Item:', item);

  // Let's assume the item type for MosaicWindow is 'mosaic-window' or similar,
  // or perhaps it's identified by the structure of 'item'.
  // The 'item' object for react-mosaic-component usually contains the 'mosaicId' and the 'node' (which is the ViewId).
  
  let draggedNodeId: EditorViewId | null = null;
  if (item && typeof item.node === 'string') {
    draggedNodeId = item.node as EditorViewId;
  }

  if (!draggedNodeId) { // Only render if we have a valid node ID from the item
      // And if the itemType matches what react-mosaic uses (e.g., from MosaicDragType.WINDOW)
      // This check needs to be more specific once itemType is known.
      // A common item type from react-mosaic might be imported if available, e.g., MosaicDragType.WINDOW
      // For now, we'll be a bit lenient to see if we can get it rendering.
      // A more robust check would be: if (itemType !== EXPECTED_MOSAIC_ITEM_TYPE) return null;
    return null; 
  }

  const panelTitle = MOSAIC_WINDOW_TITLES_DRAG_LAYER[draggedNodeId] || 'Dragging Panel';
  const panelContent = getPanelContentForDragLayer(draggedNodeId, item);

  // Attempt to get initial dimensions if available (this is speculative)
  // Real dimensions would ideally come from the 'item' or be pre-measured.
  const initialWidth = item?.boundingClientRect?.width || 300; // Default width
  const initialHeight = item?.boundingClientRect?.height || 200; // Default height


  const transform = `translate(${currentOffset.x}px, ${currentOffset.y}px)`;

  return (
    <div style={layerStyles}>
      <div style={{ transform, WebkitTransform: transform, width: initialWidth, height: initialHeight, opacity: 0.85 }}>
        <Paper
          elevation={8}
          square
          sx={{
            height: '100%',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            backgroundColor: 'background.paper',
            border: '1px solid primary.main'
          }}
        >
          <CustomPanelHeader title={panelTitle} isPreview={true} />
          <Box sx={{ flexGrow: 1, overflow: 'auto', p: 1 }}>
            {panelContent}
            {/* For debugging item structure: */}
            {/* <pre style={{fontSize: '10px'}}>{JSON.stringify(item, null, 2)}</pre> */}
          </Box>
        </Paper>
      </div>
    </div>
  );
};

export default CustomMosaicDragLayer; 
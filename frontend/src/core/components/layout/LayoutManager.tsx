import React from 'react'; // Removed useState, useEffect as state is now controlled by parent
import {
  Mosaic,
  MosaicNode,
  MosaicWindow,
  MosaicBranch,
  MosaicDirection,
} from 'react-mosaic-component';
import 'react-mosaic-component/react-mosaic-component.css'; // Default styles
import { Paper, Typography, Box } from '@mui/material'; // For panel content styling

// Define keys for our panels (Views)
export enum ViewId {
  TOOL_PANEL = 'toolPanel',
  FILE_EXPLORER = 'fileExplorer',
  NAVIGATOR = 'navigator',
  SETTINGS = 'settings',
  DATA_VISUALIZATION = 'dataVisualization',
  CONTENT_PANEL = 'contentPanel', // Retained for the bottom panel
  EMPTY_VIEW = 'empty', // A placeholder for now
}

// Titles for the windows
const TITLES: Record<ViewId | string, string> = {
  [ViewId.TOOL_PANEL]: 'Tools',
  [ViewId.FILE_EXPLORER]: 'File Explorer',
  [ViewId.NAVIGATOR]: 'Navigator',
  [ViewId.SETTINGS]: 'Settings',
  [ViewId.DATA_VISUALIZATION]: 'Data Visualization',
  [ViewId.CONTENT_PANEL]: 'Output Panel', // Changed title for clarity
  [ViewId.EMPTY_VIEW]: 'Panel',
  'mainCanvas': 'Image Editor', // Add title for mainCanvas if it has one in mosaic
};

// const MOBI_LAYOUT_STORAGE_KEY = 'mobiLayout'; // Persistence will be handled by parent

// Use a generic type for ViewId in LayoutManager for flexibility
// This allows ImageEditorPage to use its extended EditorViewId type.
interface LayoutManagerProps<T extends string = ViewId> {
  renderTile: (id: T, path: MosaicBranch[]) => JSX.Element;
  layout: MosaicNode<T> | null; // Layout is now a controlled prop
  onChange: (newNode: MosaicNode<T> | null) => void; // onChange is now mandatory for parent to update layout
  // initialLayout prop is removed, parent handles initialization including localStorage
}

const LayoutManager = <T extends string = ViewId>(props: LayoutManagerProps<T>) => {
  const { renderTile, layout, onChange } = props;
  
  // Internal state and useEffect for persistence are removed.
  // LayoutManager is now fully controlled by its parent via 'layout' and 'onChange'.

  if (!layout) {
    // Parent is responsible for deciding what to show when layout is null (e.g. a reset button)
    // This component will just render nothing or a minimal message if parent passes null.
    return (
      <Box sx={{ p: 2, textAlign: 'center' }}>
        <Typography>Layout is empty.</Typography> 
        {/* Or simply: return null; */}
      </Box>
    );
  }

  return (
    <Mosaic<T>
      renderTile={renderTile} 
      value={layout} // Use layout prop directly
      onChange={onChange} // Pass parent's onChange directly
      className="mosaic-custom-theme"
      resize={{ minimumPaneSizePercentage: 1 }} // Added to allow smaller panel sizes
    />
  );
};

export default LayoutManager; 
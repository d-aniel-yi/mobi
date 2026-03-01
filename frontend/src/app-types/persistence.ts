import { MosaicNode } from 'react-mosaic-component';

/**
 * Defines the state of a single floating panel, including its position and size.
 * This is what gets stored, so it only includes data that needs to be persisted.
 */
export interface FloatingPanelState {
  position: {
    x: number;
    y: number;
  };
  size: {
    width: number;
    height: number;
  };
}

/**
 * Represents the complete UI persistence state for a user.
 * This includes the layout of tiled panels (mosaic) and the state of any floating panels.
 */
export interface UserUIPersistenceState {
  mosaicLayout: MosaicNode<string> | null;
  floatingPanels: {
    [panelId: string]: FloatingPanelState;
  };
  fileExplorer: {
    lastActiveFileId?: string | null;
    expandedFolderIds?: string[];
  };
  lastActiveTool?: string;
  /**
   * Stores the last-used variant for the Path tool ("path" vs "edge_path").
   * If absent, the UI should default to "path".
   */
  lastPathToolMode?: 'path' | 'edge_path';
  /**
   * Stores the default label class id used by rectangle and polygon tools.
   */
  defaultLabelClassId?: string;
} 
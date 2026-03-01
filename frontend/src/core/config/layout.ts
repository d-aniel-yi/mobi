import { MosaicNode, MosaicDirection } from 'react-mosaic-component';
import { ViewId } from '@core/components/layout/LayoutManager';

// Define a more specific type for the main canvas panel if it's part of the mosaic
export const CANVAS_VIEW_ID = 'mainCanvas' as const; // Unique ID not in ViewId enum if treated specially
export type EditorViewId = ViewId | typeof CANVAS_VIEW_ID;

// Define the default layout structure that will be used if nothing is in localStorage
export const getDefaultLayout = (): MosaicNode<EditorViewId> => {
  const mainApplicationAreaLayout: MosaicNode<EditorViewId> = {
    direction: 'row' as MosaicDirection,
    first: {
      direction: 'column' as MosaicDirection,
      first: ViewId.TOOL_PANEL,
      second: ViewId.FILE_EXPLORER,
      splitPercentage: 45,
    } as MosaicNode<EditorViewId>,
    second: {
      direction: 'row' as MosaicDirection,
      first: CANVAS_VIEW_ID,
      second: {
        direction: 'column' as MosaicDirection,
        first: ViewId.NAVIGATOR,
        second: {
          direction: 'column' as MosaicDirection,
          first: ViewId.SETTINGS,
          second: ViewId.DATA_VISUALIZATION,
          splitPercentage: 50,
        } as MosaicNode<EditorViewId>,
        splitPercentage: 33,
      } as MosaicNode<EditorViewId>,
      splitPercentage: 75,
    } as MosaicNode<EditorViewId>,
    splitPercentage: 20,
  };

  return {
    direction: 'column' as MosaicDirection,
    first: mainApplicationAreaLayout,
    second: ViewId.CONTENT_PANEL,
    splitPercentage: 90,
  };
};

// Titles record for mosaic windows - ensuring all EditorViewId keys are covered for titles
export const MOSAIC_WINDOW_TITLES: Record<EditorViewId, string> = {
  [ViewId.TOOL_PANEL]: 'Tools',
  [ViewId.FILE_EXPLORER]: 'File Explorer',
  [ViewId.NAVIGATOR]: 'Navigator',
  [ViewId.SETTINGS]: 'Settings',
  [ViewId.CONTENT_PANEL]: 'Output Panel',
  [ViewId.DATA_VISUALIZATION]: 'Data Visualization',
  [ViewId.EMPTY_VIEW]: 'Panel',
  [CANVAS_VIEW_ID]: 'Image Editor',
};

export const MOBI_LAYOUT_STORAGE_KEY = 'mobiLayout'; 
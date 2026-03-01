import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { RootState } from '@core/store'; // Assuming RootState is here for selector typing

// Define the structure for a single shortcut
// A shortcut is a string, e.g., "s", "ctrl+k", "shift+alt+p"
// We'll store the key combination as a string.
// The key of the map will be the tool ID.
export interface Shortcuts {
  [toolId: string]: string;
}

// Define the state structure for shortcuts
export interface ShortcutState {
  shortcuts: Shortcuts;
}

// Define initial default shortcuts based on common practices and available tools
// These are just examples and can be refined.
const defaultShortcuts: Shortcuts = {
  'select': 's', // Select / Edit
  'pan': 'h',    // Pan (Hand tool)
  'crop': 'c',
  'rotate': 'r',
  // 'zoom_in': '=', // Often + or =
  // 'zoom_out': '-',// Often -
  // 'fit_screen': '0',
  'distance': 'd',
  'calibrate': 'k', // Calibrate
  'angle': 'a',
  'path': 'p',
  'polygon': 'o', // o for polygon
  'rectangle': 'r', // Note: 'r' is also for rotate, this needs thought or a more complex system
  'samPolygon': 'shift+a', // SAM Auto-segment
  'templateMatch': 't',
  // Processing tools - less common to have direct shortcuts, but possible
  'contrastbrightness': '',
  'threshold': '',
  'detection': '', // Edge Filter
  'filter': '',
  // 'auto_detect': '', // Not implemented
  // Actions - might not be part of this direct tool selection shortcut system
  // 'undo': 'ctrl+z',
  // 'redo': 'ctrl+y',
  // 'export_image_action': '',
};

const initialState: ShortcutState = {
  shortcuts: defaultShortcuts,
};

const shortcutSlice = createSlice({
  name: 'shortcuts',
  initialState,
  reducers: {
    setShortcut(state, action: PayloadAction<{ toolId: string; shortcut: string }>) {
      state.shortcuts[action.payload.toolId] = action.payload.shortcut;
    },
    resetShortcuts(state) {
      state.shortcuts = defaultShortcuts;
    },
    // Action to load shortcuts, e.g., from persistence (localStorage)
    loadShortcuts(state, action: PayloadAction<Shortcuts>) {
        // Basic merge: incoming shortcuts overwrite defaults
        // More sophisticated merging might be needed if we want to preserve defaults for unset keys
        state.shortcuts = { ...defaultShortcuts, ...action.payload };
    }
  },
});

export const { setShortcut, resetShortcuts, loadShortcuts } = shortcutSlice.actions;

// Selector to get all shortcuts
export const selectAllShortcuts = (state: RootState): Shortcuts => state.shortcuts.shortcuts;

// Selector to get a specific shortcut by toolId
export const selectShortcutByToolId = (toolId: string) => (state: RootState): string | undefined => state.shortcuts.shortcuts[toolId];

export default shortcutSlice.reducer;

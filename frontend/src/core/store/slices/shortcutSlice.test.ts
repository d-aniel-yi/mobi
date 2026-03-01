import shortcutReducer, {
  ShortcutState,
  setShortcut,
  resetShortcuts,
  loadShortcuts,
  selectAllShortcuts,
  selectShortcutByToolId,
  Shortcuts, // Ensure Shortcuts type is exported from slice if not already
} from './shortcutSlice'; // Adjust path as needed

const defaultInitialState: ShortcutState = {
  shortcuts: {
    'select': 's',
    'pan': 'h',
    'crop': 'c',
    'rotate': 'r',
    'distance': 'd',
    'calibrate': 'k',
    'angle': 'a',
    'path': 'p',
    'polygon': 'o',
    'rectangle': 'r',
    'samPolygon': 'shift+a',
    'templateMatch': 't',
    'contrastbrightness': '',
    'threshold': '',
    'detection': '',
    'filter': '',
  },
};

describe('shortcutSlice', () => {
  let initialState: ShortcutState;

  beforeEach(() => {
    // Deep clone to ensure tests are isolated
    initialState = JSON.parse(JSON.stringify(defaultInitialState));
  });

  it('should handle initial state', () => {
    expect(shortcutReducer(undefined, { type: 'unknown' })).toEqual(defaultInitialState);
  });

  it('should handle setShortcut', () => {
    const actual = shortcutReducer(initialState, setShortcut({ toolId: 'pan', shortcut: 'p+a+n' }));
    expect(actual.shortcuts['pan']).toEqual('p+a+n');
  });

  it('should handle setShortcut for a new tool', () => {
    const actual = shortcutReducer(initialState, setShortcut({ toolId: 'newTool', shortcut: 'ctrl+n' }));
    expect(actual.shortcuts['newTool']).toEqual('ctrl+n');
  });

  it('should handle resetShortcuts', () => {
    // First, change a shortcut
    let state = shortcutReducer(initialState, setShortcut({ toolId: 'select', shortcut: 'x' }));
    expect(state.shortcuts['select']).toEqual('x');
    // Then, reset
    state = shortcutReducer(state, resetShortcuts());
    expect(state.shortcuts).toEqual(defaultInitialState.shortcuts);
  });

  it('should handle loadShortcuts', () => {
    const newShortcutsToLoad: Shortcuts = {
      'select': 'alt+s',
      'pan': 'alt+h',
      'newTool': 'ctrl+shift+t',
    };
    const actual = shortcutReducer(initialState, loadShortcuts(newShortcutsToLoad));
    // It should merge, overwriting existing and adding new ones, keeping defaults for others
    expect(actual.shortcuts['select']).toEqual('alt+s');
    expect(actual.shortcuts['pan']).toEqual('alt+h');
    expect(actual.shortcuts['newTool']).toEqual('ctrl+shift+t');
    expect(actual.shortcuts['crop']).toEqual('c'); // From default
  });

  it('should handle loadShortcuts with empty payload (effectively reset to defaults)', () => {
    const actual = shortcutReducer(initialState, loadShortcuts({}));
     // loadShortcuts merges with defaults, so providing an empty object should result in defaults.
    expect(actual.shortcuts).toEqual(defaultInitialState.shortcuts);
  });


  // Test selectors
  describe('selectors', () => {
    const mockState = {
      shortcuts: initialState, // The slice's state is nested under 'shortcuts' key in RootState
    };
    // Create a RootState-like object for testing selectors
    const rootState = { shortcuts: initialState } as any; // Cast for simplicity

    it('selectAllShortcuts should return all shortcuts', () => {
      expect(selectAllShortcuts(rootState)).toEqual(initialState.shortcuts);
    });

    it('selectShortcutByToolId should return the specific shortcut', () => {
      expect(selectShortcutByToolId('pan')(rootState)).toEqual('h');
    });

    it('selectShortcutByToolId should return undefined for non-existent tool', () => {
      expect(selectShortcutByToolId('nonExistentTool')(rootState)).toBeUndefined();
    });
  });
});

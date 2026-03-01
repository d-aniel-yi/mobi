import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import type { RootState } from '@core/store';
import { setShortcut, resetShortcuts, loadShortcuts } from '@core/store/slices/shortcutSlice';

// Key for storing shortcuts in localStorage
const SHORTCUTS_STORAGE_KEY = 'mobiShortcuts';

// Create a listener middleware to handle persistence
export const shortcutPersistenceMiddleware = createListenerMiddleware();

// Listener for setting a single shortcut
shortcutPersistenceMiddleware.startListening({
  actionCreator: setShortcut,
  effect: (action, listenerApi) => {
    // Get the updated state
    const state = listenerApi.getState() as RootState;
    const { shortcuts } = state.shortcuts;

    // Save the entire shortcuts object to localStorage
    try {
      localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(shortcuts));
    } catch (error) {
      console.warn('Could not save shortcuts to localStorage:', error);
    }
  },
});

// Listener for resetting all shortcuts
shortcutPersistenceMiddleware.startListening({
  actionCreator: resetShortcuts,
  effect: () => {
    // Remove the shortcuts from localStorage to revert to defaults on next load
    try {
      localStorage.removeItem(SHORTCUTS_STORAGE_KEY);
    } catch (error) {
      console.warn('Could not remove shortcuts from localStorage:', error);
    }
  },
});

/**
 * Loads shortcuts from localStorage.
 * This should be called once when the application initializes.
 * @returns The loaded shortcuts or null if not found or invalid.
 */
export const loadShortcutsFromStorage = () => {
  try {
    const persistedShortcuts = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (persistedShortcuts) {
      return JSON.parse(persistedShortcuts);
    }
  } catch (error) {
    console.warn('Could not load shortcuts from localStorage:', error);
    // On error, we can choose to clear the invalid entry
    localStorage.removeItem(SHORTCUTS_STORAGE_KEY);
  }
  return null;
}; 
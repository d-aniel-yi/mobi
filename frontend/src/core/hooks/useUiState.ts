import { useState, useEffect, useCallback } from 'react';
import { MosaicNode } from 'react-mosaic-component';
import { User } from '@app-types/user';
import { UserUIPersistenceState, FloatingPanelState } from '@app-types/persistence';
import { getDefaultLayout, EditorViewId } from '@core/config/layout';

/**
 * Creates a user-specific key for storing UI state in localStorage.
 * @param userId The ID of the current user.
 * @returns A string to be used as a localStorage key.
 */
const getStorageKey = (userId: string) => `mobi-ui-persistence-${userId}`;

/**
 * Custom hook to manage user-specific UI state, including mosaic and floating panel layouts.
 * It handles loading state from localStorage, providing defaults, and persisting changes.
 *
 * @param currentUser The currently authenticated user object, or null if logged out.
 * @returns An object containing the current UI state and setters.
 */
export const useUiState = (currentUser: User | null) => {
  const [mosaicLayout, setMosaicLayout] = useState<MosaicNode<EditorViewId> | null>(getDefaultLayout());
  const [floatingPanels, setFloatingPanels] = useState<Record<string, FloatingPanelState>>({});
  const [fileExplorerState, setFileExplorerState] = useState<UserUIPersistenceState['fileExplorer']>({});

  // Effect to load state from localStorage when the user changes
  useEffect(() => {
    if (currentUser) {
      try {
        const storageKey = getStorageKey(currentUser.id);
        const savedStateRaw = localStorage.getItem(storageKey);
        if (savedStateRaw) {
          const savedState: UserUIPersistenceState = JSON.parse(savedStateRaw);
          setMosaicLayout((savedState.mosaicLayout as MosaicNode<EditorViewId>) ?? getDefaultLayout());
          setFloatingPanels(savedState.floatingPanels ?? {});
          setFileExplorerState(savedState.fileExplorer ?? {});
        } else {
          // No saved state, so set defaults
          setMosaicLayout(getDefaultLayout());
          setFloatingPanels({});
          setFileExplorerState({});
        }
      } catch (error) {
        console.error("Failed to load or parse UI state from localStorage:", error);
        // Fallback to defaults in case of parsing errors
        setMosaicLayout(getDefaultLayout());
        setFloatingPanels({});
        setFileExplorerState({});
      }
    } else {
      // User is logged out, reset to default state
      setMosaicLayout(getDefaultLayout());
      setFloatingPanels({});
      setFileExplorerState({});
    }
  }, [currentUser]);

  // Debounced save function
  const debouncedSave = useCallback(
    debounce((state: UserUIPersistenceState) => {
      if (currentUser) {
        try {
          const storageKey = getStorageKey(currentUser.id);
          localStorage.setItem(storageKey, JSON.stringify(state));
        } catch (error) {
          console.error("Failed to save UI state to localStorage:", error);
        }
      }
    }, 500), // 500ms debounce delay
    [currentUser]
  );

  // Effect to save state to localStorage whenever it changes
  useEffect(() => {
    if (currentUser) {
      const stateToSave: UserUIPersistenceState = {
        mosaicLayout,
        floatingPanels,
        fileExplorer: fileExplorerState,
      };
      debouncedSave(stateToSave);
    }
  }, [mosaicLayout, floatingPanels, fileExplorerState, currentUser, debouncedSave]);

  return {
    mosaicLayout,
    setMosaicLayout,
    floatingPanels,
    setFloatingPanels,
    fileExplorerState,
    setFileExplorerState,
  };
};

// Simple debounce utility
function debounce<F extends (...args: any[]) => any>(func: F, waitFor: number) {
  let timeout: NodeJS.Timeout | null = null;

  const debounced = (...args: Parameters<F>) => {
    if (timeout !== null) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(() => func(...args), waitFor);
  };

  return debounced as (...args: Parameters<F>) => void;
} 
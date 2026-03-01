import { useCallback, useEffect, useRef } from 'react';
import { useResponsiveFileExplorer } from './useResponsiveFileExplorer';

/**
 * Phase 4: Responsive Accessibility Hook
 * 
 * Provides accessibility features that adapt to responsive breakpoints:
 * - Screen reader announcements for responsive state changes
 * - Keyboard navigation helpers
 * - ARIA attributes that change based on screen size
 * - Focus management for responsive layouts
 */

export interface AccessibilityHelpers {
  // Screen reader announcements
  announceResponsiveChange: (message: string) => void;
  announceFileExplorerState: (itemCount: number, isFiltered: boolean, searchQuery?: string) => void;
  
  // ARIA attributes that adapt to responsive state
  getResponsiveAriaLabel: (baseLabel: string, context?: string) => string;
  getListItemAriaLabel: (name: string, type: 'file' | 'folder', isExpanded?: boolean, hasChildren?: boolean) => string;
  getSearchAriaLabel: () => string;
  
  // Keyboard navigation helpers
  getKeyboardInstructions: () => string;
  shouldShowKeyboardHints: boolean;
  
  // Focus management
  announceFocusChange: (elementType: string, elementName?: string) => void;
  announceListNavigation: (currentIndex: number, totalItems: number, itemName: string) => void;
}

export const useResponsiveAccessibility = (): AccessibilityHelpers => {
  const { breakpoints, currentSize } = useResponsiveFileExplorer();
  const liveRegionRef = useRef<HTMLDivElement | null>(null);

  // Create live region for screen reader announcements
  useEffect(() => {
    if (!liveRegionRef.current) {
      const liveRegion = document.createElement('div');
      liveRegion.setAttribute('aria-live', 'polite');
      liveRegion.setAttribute('aria-atomic', 'true');
      liveRegion.setAttribute('class', 'sr-only');
      liveRegion.style.position = 'absolute';
      liveRegion.style.width = '1px';
      liveRegion.style.height = '1px';
      liveRegion.style.padding = '0';
      liveRegion.style.margin = '-1px';
      liveRegion.style.overflow = 'hidden';
      liveRegion.style.clip = 'rect(0, 0, 0, 0)';
      liveRegion.style.whiteSpace = 'nowrap';
      liveRegion.style.border = '0';
      
      document.body.appendChild(liveRegion);
      liveRegionRef.current = liveRegion;
    }

    return () => {
      if (liveRegionRef.current) {
        document.body.removeChild(liveRegionRef.current);
        liveRegionRef.current = null;
      }
    };
  }, []);

  // Announce responsive state changes
  const announceResponsiveChange = useCallback((message: string) => {
    if (liveRegionRef.current && breakpoints.showMinimalFeatures) {
      // Only announce on minimal features to avoid spam on desktop
      liveRegionRef.current.textContent = `Layout changed to ${currentSize} mode. ${message}`;
    }
  }, [breakpoints.showMinimalFeatures, currentSize]);

  // Announce file explorer state changes
  const announceFileExplorerState = useCallback((itemCount: number, isFiltered: boolean, searchQuery?: string) => {
    if (liveRegionRef.current) {
      let message = `File explorer showing ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`;
      
      if (isFiltered && searchQuery) {
        message += ` matching "${searchQuery}"`;
      }
      
      if (breakpoints.showMinimalFeatures) {
        message += `. In ${currentSize} mode.`;
      }
      
      liveRegionRef.current.textContent = message;
    }
  }, [breakpoints.showMinimalFeatures, currentSize]);

  // Generate responsive ARIA labels
  const getResponsiveAriaLabel = useCallback((baseLabel: string, context?: string) => {
    let label = baseLabel;
    
    if (breakpoints.showMinimalFeatures && context) {
      label += `. ${context}`;
    }
    
    if (breakpoints.showEmergencyMode) {
      label += `. Compact view active`;
    }
    
    return label;
  }, [breakpoints.showMinimalFeatures, breakpoints.showEmergencyMode]);

  // Generate list item ARIA labels
  const getListItemAriaLabel = useCallback((
    name: string, 
    type: 'file' | 'folder', 
    isExpanded?: boolean, 
    hasChildren?: boolean
  ) => {
    let label = `${name}, ${type}`;
    
    if (type === 'folder' && hasChildren) {
      label += `, ${isExpanded ? 'expanded' : 'collapsed'}`;
    }
    
    if (breakpoints.showMinimalFeatures) {
      if (type === 'folder' && hasChildren) {
        label += `. Use Enter to ${isExpanded ? 'collapse' : 'expand'}`;
      }
      label += `. Use arrow keys to navigate`;
    }
    
    return label;
  }, [breakpoints.showMinimalFeatures]);

  // Generate search ARIA label
  const getSearchAriaLabel = useCallback(() => {
    let label = 'Search files and folders';
    
    if (breakpoints.showMinimalFeatures) {
      label += '. Results will update as you type';
    }
    
    if (breakpoints.showEmergencyMode) {
      label += '. Compact search mode';
    }
    
    return label;
  }, [breakpoints.showMinimalFeatures, breakpoints.showEmergencyMode]);

  // Generate keyboard instructions
  const getKeyboardInstructions = useCallback(() => {
    if (breakpoints.showEmergencyMode) {
      return 'Use Tab to navigate, Enter to select, Escape to close menus';
    }
    
    if (breakpoints.showMinimalFeatures) {
      return 'Use arrow keys to navigate, Enter to expand folders, Space to select, F2 to rename, Delete to remove, Shift+F10 for context menu';
    }
    
    return 'Use arrow keys to navigate, Enter to expand folders, Space to select files, F2 to rename, Delete to remove items, Right-click or Shift+F10 for context menu';
  }, [breakpoints.showEmergencyMode, breakpoints.showMinimalFeatures]);

  // Determine if keyboard hints should be shown
  const shouldShowKeyboardHints = breakpoints.showMinimalFeatures || breakpoints.showEmergencyMode;

  // Announce focus changes
  const announceFocusChange = useCallback((elementType: string, elementName?: string) => {
    if (liveRegionRef.current && breakpoints.showMinimalFeatures) {
      let message = `Focused ${elementType}`;
      if (elementName) {
        message += ` ${elementName}`;
      }
      liveRegionRef.current.textContent = message;
    }
  }, [breakpoints.showMinimalFeatures]);

  // Announce list navigation
  const announceListNavigation = useCallback((currentIndex: number, totalItems: number, itemName: string) => {
    if (liveRegionRef.current && breakpoints.showMinimalFeatures) {
      const position = `${currentIndex + 1} of ${totalItems}`;
      liveRegionRef.current.textContent = `${itemName}, ${position}`;
    }
  }, [breakpoints.showMinimalFeatures]);

  return {
    announceResponsiveChange,
    announceFileExplorerState,
    getResponsiveAriaLabel,
    getListItemAriaLabel,
    getSearchAriaLabel,
    getKeyboardInstructions,
    shouldShowKeyboardHints,
    announceFocusChange,
    announceListNavigation,
  };
}; 
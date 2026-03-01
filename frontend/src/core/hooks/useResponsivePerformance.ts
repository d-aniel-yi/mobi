import { useMemo, useCallback, useRef, useEffect } from 'react';
import { useResponsiveFileExplorer } from './useResponsiveFileExplorer';

/**
 * Phase 4: Responsive Performance Optimization Hook
 * 
 * Adapts performance strategies based on responsive breakpoints:
 * - Virtualization settings for different screen sizes
 * - Debounce timings for search and resize operations
 * - Animation and transition preferences
 * - Memory optimization strategies
 */

export interface PerformanceSettings {
  // Virtualization optimizations
  virtualization: {
    overscanCount: number;
    itemHeight: number;
    bufferSize: number;
    enableSmoothScrolling: boolean;
  };
  
  // Timing optimizations
  timing: {
    searchDebounceMs: number;
    resizeDebounceMs: number;
    tooltipDelay: number;
    animationDuration: number;
  };
  
  // Rendering optimizations
  rendering: {
    enableTransitions: boolean;
    enableAnimations: boolean;
    enableShadows: boolean;
    reduceMotion: boolean;
    lazyLoadImages: boolean;
  };
  
  // Memory optimizations
  memory: {
    maxCachedItems: number;
    enableGarbageCollection: boolean;
    compactMode: boolean;
  };
}

export interface PerformanceHelpers {
  settings: PerformanceSettings;
  
  // Debounced functions
  createDebouncedSearch: (callback: (query: string) => void) => (query: string) => void;
  createDebouncedResize: (callback: () => void) => () => void;
  
  // Performance monitoring
  measureRenderTime: (componentName: string, renderFn: () => void) => void;
  shouldSkipRender: (lastRenderTime: number) => boolean;
  
  // Memory management
  cleanup: () => void;
  getMemoryUsage: () => { estimated: number; items: number };
}

export const useResponsivePerformance = (): PerformanceHelpers => {
  const { breakpoints, currentSize } = useResponsiveFileExplorer();
  const searchTimeoutRef = useRef<NodeJS.Timeout>();
  const resizeTimeoutRef = useRef<NodeJS.Timeout>();
  const renderTimesRef = useRef<Map<string, number>>(new Map());
  const lastFrameTimeRef = useRef<number>(0);

  // Phase 4: Responsive performance settings
  const settings: PerformanceSettings = useMemo(() => {
    // Base settings that scale with device capabilities
    const isLowPowerDevice = breakpoints.showEmergencyMode || breakpoints.isVeryNarrow;
    const isMidPowerDevice = breakpoints.showMinimalFeatures;
    const isHighPowerDevice = breakpoints.showFullFeatures;

    return {
      virtualization: {
        // Reduce virtualization overhead on smaller screens
        overscanCount: isLowPowerDevice ? 5 : isMidPowerDevice ? 10 : 15,
        itemHeight: breakpoints.isVeryNarrow ? 32 : breakpoints.showMinimalFeatures ? 34 : 36,
        bufferSize: isLowPowerDevice ? 50 : isMidPowerDevice ? 100 : 200,
        enableSmoothScrolling: isHighPowerDevice,
      },
      
      timing: {
        // Longer debounces on slower devices
        searchDebounceMs: isLowPowerDevice ? 500 : isMidPowerDevice ? 300 : 150,
        resizeDebounceMs: isLowPowerDevice ? 250 : isMidPowerDevice ? 150 : 100,
        tooltipDelay: breakpoints.isVeryNarrow ? 1000 : breakpoints.showMinimalFeatures ? 700 : 500,
        animationDuration: isLowPowerDevice ? 0 : isMidPowerDevice ? 150 : 200,
      },
      
      rendering: {
        // Disable expensive effects on lower-power devices
        enableTransitions: !isLowPowerDevice,
        enableAnimations: isHighPowerDevice,
        enableShadows: isHighPowerDevice,
        reduceMotion: isLowPowerDevice || isMidPowerDevice,
        lazyLoadImages: !isHighPowerDevice,
      },
      
      memory: {
        // Aggressive memory management on constrained devices
        maxCachedItems: isLowPowerDevice ? 100 : isMidPowerDevice ? 500 : 1000,
        enableGarbageCollection: isLowPowerDevice || isMidPowerDevice,
        compactMode: isLowPowerDevice,
      },
    };
  }, [breakpoints, currentSize]);

  // Phase 4: Debounced search function
  const createDebouncedSearch = useCallback((callback: (query: string) => void) => {
    return (query: string) => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
      
      searchTimeoutRef.current = setTimeout(() => {
        callback(query);
      }, settings.timing.searchDebounceMs);
    };
  }, [settings.timing.searchDebounceMs]);

  // Phase 4: Debounced resize function
  const createDebouncedResize = useCallback((callback: () => void) => {
    return () => {
      if (resizeTimeoutRef.current) {
        clearTimeout(resizeTimeoutRef.current);
      }
      
      resizeTimeoutRef.current = setTimeout(() => {
        callback();
      }, settings.timing.resizeDebounceMs);
    };
  }, [settings.timing.resizeDebounceMs]);

  // Phase 4: Performance monitoring
  const measureRenderTime = useCallback((componentName: string, renderFn: () => void) => {
    if (!settings.memory.enableGarbageCollection) {
      renderFn();
      return;
    }

    const startTime = performance.now();
    renderFn();
    const endTime = performance.now();
    const renderTime = endTime - startTime;
    
    renderTimesRef.current.set(componentName, renderTime);
    
    // Log slow renders in development
    if (process.env.NODE_ENV === 'development' && renderTime > 16) {
      console.warn(`Slow render detected: ${componentName} took ${renderTime.toFixed(2)}ms`);
    }
  }, [settings.memory.enableGarbageCollection]);

  // Phase 4: Frame rate management
  const shouldSkipRender = useCallback((lastRenderTime: number) => {
    if (!settings.rendering.reduceMotion) return false;
    
    const now = performance.now();
    const timeSinceLastRender = now - lastRenderTime;
    
    // Skip renders that are too frequent on low-power devices
    const minFrameTime = settings.memory.compactMode ? 33 : 16; // 30fps vs 60fps
    return timeSinceLastRender < minFrameTime;
  }, [settings.rendering.reduceMotion, settings.memory.compactMode]);

  // Phase 4: Memory cleanup
  const cleanup = useCallback(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    if (resizeTimeoutRef.current) {
      clearTimeout(resizeTimeoutRef.current);
    }
    
    // Clear render time cache periodically
    if (renderTimesRef.current.size > settings.memory.maxCachedItems) {
      renderTimesRef.current.clear();
    }
  }, [settings.memory.maxCachedItems]);

  // Phase 4: Memory usage estimation
  const getMemoryUsage = useCallback(() => {
    const renderTimes = renderTimesRef.current;
    const estimatedBytes = renderTimes.size * 32; // Rough estimate per entry
    
    return {
      estimated: estimatedBytes,
      items: renderTimes.size,
    };
  }, []);

  // Phase 4: Automatic cleanup on unmount or responsive state change
  useEffect(() => {
    return cleanup;
  }, [cleanup, currentSize]);

  // Phase 4: Periodic garbage collection for low-power devices
  useEffect(() => {
    if (!settings.memory.enableGarbageCollection) return;
    
    const interval = setInterval(() => {
      cleanup();
    }, 30000); // Clean up every 30 seconds
    
    return () => clearInterval(interval);
  }, [settings.memory.enableGarbageCollection, cleanup]);

  return {
    settings,
    createDebouncedSearch,
    createDebouncedResize,
    measureRenderTime,
    shouldSkipRender,
    cleanup,
    getMemoryUsage,
  };
}; 
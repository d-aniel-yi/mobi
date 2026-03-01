import { useMediaQuery, useTheme } from '@mui/material';
import { useMemo } from 'react';

/**
 * Phase 4: Unified Responsive Hook for File Explorer
 * 
 * Consolidates all responsive logic into a single hook for:
 * - Consistent breakpoints across all components
 * - Better performance (single source of truth)
 * - Easier maintenance and updates
 * - Type safety and autocompletion
 */

export interface ResponsiveBreakpoints {
  // Core breakpoints
  isDesktop: boolean;      // 1200px+
  isTablet: boolean;       // 900px - 1199px
  isMobile: boolean;       // 600px - 899px
  isNarrow: boolean;       // 400px - 599px
  isVeryNarrow: boolean;   // 300px - 399px
  isUltraCompact: boolean; // < 300px
  
  // Specific width breakpoints for fine-grained control
  isWide: boolean;         // 300px+ (list item spacing)
  isMedium: boolean;       // 250px+ (list item medium spacing)
  isMinimal: boolean;      // 200px+ (list item minimal spacing)
  
  // Convenience flags
  showFullFeatures: boolean;    // Desktop experience
  showReducedFeatures: boolean; // Tablet/Mobile experience
  showMinimalFeatures: boolean; // Narrow/Very narrow experience
  showEmergencyMode: boolean;   // Ultra compact mode
}

export interface ResponsiveSizing {
  // Header sizing
  header: {
    buttonSpacing: number;
    iconSize: 'small' | 'medium' | 'large';
    fontSize: string;
    padding: number;
  };
  
  // List item sizing
  listItem: {
    indentationMultiplier: number;
    iconSpacing: number;
    chevronSpacing: number;
    fontSize: string;
    minHeight: number;
    chevronSize: { width: number; height: number; padding: number };
  };
  
  // Context menu sizing
  contextMenu: {
    minWidth: number;
    maxWidth: number;
    itemHeight: number;
    iconSize: 'small' | 'medium';
    fontSize: string;
    padding: number;
  };
  
  // Upload status sizing
  uploadStatus: {
    maxWidth: number;
    minWidth: number;
    fontSize: string;
    progressBarHeight: number;
    spinnerSize: number;
    margin: number;
  };
  
  // Empty state sizing
  emptyState: {
    iconSize: 'medium' | 'large';
    fontSize: string;
    maxWidth: number;
    padding: number;
  };
  
  // Tooltip sizing
  tooltip: {
    fontSize: string;
    maxWidth: number;
    enterDelay: number;
    placement: 'right' | 'bottom';
    disabled: boolean; // For short text on narrow screens
  };
}

export const useResponsiveFileExplorer = () => {
  const theme = useTheme();
  
  // Core breakpoint queries
  const isDesktop = useMediaQuery('(min-width: 1200px)');
  const isTablet = useMediaQuery('(min-width: 900px) and (max-width: 1199px)');
  const isMobile = useMediaQuery('(min-width: 600px) and (max-width: 899px)');
  const isNarrow = useMediaQuery('(min-width: 400px) and (max-width: 599px)');
  const isVeryNarrow = useMediaQuery('(min-width: 300px) and (max-width: 399px)');
  const isUltraCompact = useMediaQuery('(max-width: 299px)');
  
  // Specific width breakpoints
  const isWide = useMediaQuery('(min-width: 300px)');
  const isMedium = useMediaQuery('(min-width: 250px)');
  const isMinimal = useMediaQuery('(min-width: 200px)');
  
  // Compute responsive breakpoints object
  const breakpoints: ResponsiveBreakpoints = useMemo(() => ({
    isDesktop,
    isTablet,
    isMobile,
    isNarrow,
    isVeryNarrow,
    isUltraCompact,
    isWide,
    isMedium,
    isMinimal,
    showFullFeatures: isDesktop,
    showReducedFeatures: isTablet || isMobile,
    showMinimalFeatures: isNarrow || isVeryNarrow,
    showEmergencyMode: isUltraCompact,
  }), [isDesktop, isTablet, isMobile, isNarrow, isVeryNarrow, isUltraCompact, isWide, isMedium, isMinimal]);
  
  // Compute responsive sizing based on current breakpoints
  const sizing: ResponsiveSizing = useMemo(() => {
    // Determine current size category
    const currentSize = isUltraCompact ? 'ultraCompact' 
                       : isVeryNarrow ? 'veryNarrow'
                       : isNarrow ? 'narrow'
                       : isMobile ? 'mobile'
                       : isTablet ? 'tablet'
                       : 'desktop';
    
    return {
      header: {
        buttonSpacing: isWide ? 0.25 : 0.125,
        iconSize: isWide ? 'medium' : 'small',
        fontSize: isWide ? '0.85rem' : isMedium ? '0.8rem' : '0.75rem',
        padding: isWide ? 1 : 0.5,
      },
      
      listItem: {
        indentationMultiplier: isWide ? 2 : isMedium ? 1.5 : isMinimal ? 1.2 : 1,
        iconSpacing: isWide ? 1 : isMedium ? 0.75 : 0.5,
        chevronSpacing: isWide ? 0.5 : isMedium ? 0.25 : 0,
        fontSize: isWide ? '0.875rem' : isMedium ? '0.8rem' : '0.75rem',
        minHeight: isWide ? 36 : isMedium ? 34 : 32,
        chevronSize: isWide 
          ? { width: 40, height: 40, padding: 8 }
          : isMedium 
            ? { width: 20, height: 20, padding: 2 }
            : { width: 16, height: 16, padding: 1 },
      },
      
      contextMenu: {
        minWidth: isVeryNarrow ? 140 : isNarrow ? 160 : isMobile ? 180 : 200,
        maxWidth: isVeryNarrow ? 160 : isNarrow ? 200 : isMobile ? 220 : 240,
        itemHeight: isVeryNarrow ? 36 : isNarrow ? 40 : 48,
        iconSize: isNarrow ? 'small' : 'medium',
        fontSize: isVeryNarrow ? '0.8rem' : isNarrow ? '0.85rem' : '0.875rem',
        padding: isVeryNarrow ? 1 : isNarrow ? 1.5 : 2,
      },
      
      uploadStatus: {
        maxWidth: isVeryNarrow ? 280 : isNarrow ? 320 : isMobile ? 400 : 500,
        minWidth: isVeryNarrow ? 200 : 280,
        fontSize: isVeryNarrow ? '0.75rem' : isNarrow ? '0.8rem' : '0.875rem',
        progressBarHeight: isVeryNarrow ? 6 : 8,
        spinnerSize: isVeryNarrow ? 16 : 20,
        margin: breakpoints.showReducedFeatures ? 1 : 2,
      },
      
      emptyState: {
        iconSize: isVeryNarrow ? 'medium' : 'large',
        fontSize: isVeryNarrow ? '0.8rem' : isNarrow ? '0.85rem' : '0.875rem',
        maxWidth: isVeryNarrow ? 200 : isNarrow ? 250 : 300,
        padding: isVeryNarrow ? 2 : isNarrow ? 2.5 : 3,
      },
      
      tooltip: {
        fontSize: isWide ? '0.75rem' : '0.7rem',
        maxWidth: isWide ? 300 : isNarrow ? 200 : 250,
        enterDelay: isWide ? 700 : 500,
        placement: isWide ? 'right' : 'bottom',
        disabled: breakpoints.showMinimalFeatures, // Disable on narrow screens for short text
      },
    };
  }, [breakpoints, isWide, isMedium, isMinimal, isVeryNarrow, isNarrow, isMobile, isTablet]);
  
  // Helper functions for common responsive patterns
  const getResponsiveValue = <T>(values: {
    desktop?: T;
    tablet?: T;
    mobile?: T;
    narrow?: T;
    veryNarrow?: T;
    ultraCompact?: T;
    fallback: T;
  }): T => {
    if (isUltraCompact && values.ultraCompact !== undefined) return values.ultraCompact;
    if (isVeryNarrow && values.veryNarrow !== undefined) return values.veryNarrow;
    if (isNarrow && values.narrow !== undefined) return values.narrow;
    if (isMobile && values.mobile !== undefined) return values.mobile;
    if (isTablet && values.tablet !== undefined) return values.tablet;
    if (isDesktop && values.desktop !== undefined) return values.desktop;
    return values.fallback;
  };
  
  const getResponsiveSpacing = (base: number): number => {
    return getResponsiveValue({
      desktop: base,
      tablet: base * 0.875,
      mobile: base * 0.75,
      narrow: base * 0.625,
      veryNarrow: base * 0.5,
      ultraCompact: base * 0.375,
      fallback: base,
    });
  };
  
  const getResponsiveFontSize = (base: string): string => {
    const basePx = parseFloat(base);
    return getResponsiveValue({
      desktop: `${basePx}rem`,
      tablet: `${basePx * 0.9}rem`,
      mobile: `${basePx * 0.85}rem`,
      narrow: `${basePx * 0.8}rem`,
      veryNarrow: `${basePx * 0.75}rem`,
      ultraCompact: `${basePx * 0.7}rem`,
      fallback: base,
    });
  };
  
  return {
    breakpoints,
    sizing,
    // Helper functions
    getResponsiveValue,
    getResponsiveSpacing,
    getResponsiveFontSize,
    
    // Current state helpers
    currentSize: isUltraCompact ? 'ultraCompact' 
                : isVeryNarrow ? 'veryNarrow'
                : isNarrow ? 'narrow'
                : isMobile ? 'mobile'
                : isTablet ? 'tablet'
                : 'desktop',
    
    // Accessibility helpers
    shouldReduceMotion: breakpoints.showMinimalFeatures,
    shouldShowTooltips: !breakpoints.showEmergencyMode,
    shouldUseCompactMode: breakpoints.showMinimalFeatures || breakpoints.showEmergencyMode,
  };
}; 
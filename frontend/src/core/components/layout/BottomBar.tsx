import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Box, Paper, Typography, Button, ButtonGroup, Divider } from '@mui/material';
import RulerIcon from '@mui/icons-material/Straighten';
import TaskIcon from '@mui/icons-material/Assignment';
import ResultsIcon from '@mui/icons-material/InsertChart';
import { useAppSelector } from '@core/hooks/redux';
import ContentPanel from '@core/components/layout/ContentPanel';
import styles from '@core/components/layout/BottomBar.module.css';

const BAR_HEIGHT = 32; // Assuming fixed height for the bar itself
const INITIAL_CONTENT_HEIGHT = 400;
const MIN_CONTENT_HEIGHT = 100;
const HANDLE_HEIGHT = 4; // Define handle height constant
// const MAX_CONTENT_HEIGHT = 800; // Remove fixed max height

interface BottomBarProps {
  onExpandChange: (expanded: boolean) => void;
  hasImageSelected: boolean;
  canvasRect: {
    left: number;
    width: number;
    height?: number; // Make optional or remove if truly unused here
  };
  onHeightChange: (newHeight: number) => void;
}

const BottomBar: React.FC<BottomBarProps> = ({
  onExpandChange,
  hasImageSelected,
  canvasRect,
  onHeightChange
}) => {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<number>(0);
  const [contentHeight, setContentHeight] = useState<number>(INITIAL_CONTENT_HEIGHT);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const dragData = useRef({ startY: 0, initialHeight: 0 });
  
  // Update selectors to use the new Redux slices
  const { currentImage } = useAppSelector(state => state.currentImage);
  const { isFolderSelected } = useAppSelector(state => state.imageList);
  
  const isContextActive = hasImageSelected || isFolderSelected;
  
  const handleTabChange = (newValue: number) => {
    if (activeTab === newValue && expanded) {
      setExpanded(false);
      onExpandChange(false);
      onHeightChange(BAR_HEIGHT); // Report collapsed height
    } else {
      setActiveTab(newValue);
      setExpanded(true);
      onExpandChange(true);
      // Report height using current state
      onHeightChange(BAR_HEIGHT + contentHeight); 
    }
  };

  // --- Resize Drag Handlers ---
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault(); // Prevent text selection during drag
    setIsResizing(true);
    dragData.current = {
      startY: e.clientY,
      initialHeight: contentHeight,
    };
    // Attach global listeners using the memoized handlers
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('mouseleave', handleMouseUp); // Stop if mouse leaves window
    console.log("[Resize Start]", dragData.current);
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    // Use a ref or check state directly at the start might be safer, but let's check isResizing state first
    // if (!isResizing) return; // This might use stale state if not careful

    const deltaY = e.clientY - dragData.current.startY;
    let newHeight = dragData.current.initialHeight - deltaY; // Dragging up decreases Y -> increases height
    
    // Calculate dynamic max height (40% of viewport)
    const calculatedMaxHeight = window.innerHeight * 0.4;
    
    // Clamp height using dynamic max
    newHeight = Math.max(MIN_CONTENT_HEIGHT, Math.min(newHeight, calculatedMaxHeight));
    
    // Use functional update to ensure we work with the latest state
    setContentHeight(currentHeight => {
        if (newHeight !== currentHeight) {
            onHeightChange(BAR_HEIGHT + newHeight); // Report updated total height during drag
            return newHeight;
        }
        return currentHeight;
    });

  }, [onHeightChange]); // Dependencies: only functions that don't change often

  const handleMouseUp = useCallback(() => {
    console.log("[Resize End] Cleaning up listeners...");
    setIsResizing(false); // Set state first
    // Remove global listeners using the same memoized handlers
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
    window.removeEventListener('mouseleave', handleMouseUp);
  }, [handleMouseMove]); // Dependency ensures correct listener removal if handleMouseMove changes
  // --- End Resize Drag Handlers ---

  // Cleanup listeners if component unmounts while resizing
  useEffect(() => {
    return () => {
      if (isResizing) { // Check if resizing was active on unmount
         console.log("[Resize Cleanup] Component unmounting, removing listeners.");
         window.removeEventListener('mousemove', handleMouseMove);
         window.removeEventListener('mouseup', handleMouseUp);
         window.removeEventListener('mouseleave', handleMouseUp);
      }
    };
  }, [isResizing, handleMouseMove, handleMouseUp]); // Add isResizing to deps

  // Initial height report on mount
  useEffect(() => {
    onHeightChange(BAR_HEIGHT); // Report initial collapsed height
  }, [onHeightChange]);

  // Get current image dimensions
  const imageDimensions = currentImage ? `${currentImage.width} × ${currentImage.height} px` : '-- × -- px';
  
  const totalHeight = BAR_HEIGHT + (expanded ? contentHeight : 0);
  const containerRef = useRef<HTMLDivElement>(null); // Ref for the main container

  // Adjusted to always render ContentPanel but control visibility via styles
  return (
    <Box 
      ref={containerRef}
      className={styles.container}
      sx={{ 
        height: totalHeight,
        position: 'fixed', 
        bottom: 0, 
        left: canvasRect.left, 
        width: canvasRect.width, 
        zIndex: 1200, // Ensure it's above canvas but below modals
        transition: 'height 0.3s ease-in-out' // Smooth height transition
      }}
    >
      {/* Resize Handle - Conditionally render or ensure it doesn't interfere when collapsed */}
      {expanded && (
        <Box 
          className={styles.resizeHandleHorizontal}
          onMouseDown={handleMouseDown}
          sx={{ top: 0 }} // Position handle at the very top of the content area
        />
      )}

      {/* Content Area - Always mounted, visibility controlled by parent's expanded state and its own height */}
      <Box
        className={styles.contentContainer} // Ensures consistent styling
        sx={{
          height: expanded ? contentHeight : 0, // Controls actual space taken
          display: expanded ? 'block' : 'none', // Hides content when not expanded to prevent interaction
          overflow: 'hidden', // Prevents content spill when height is 0
          position: 'relative', // For z-index stacking if needed relative to handle
          backgroundColor: (theme) => theme.palette.background.paper, // Match theme
          borderTop: (theme) => `1px solid ${theme.palette.divider}`, // Consistent top border
        }}
      >
        <ContentPanel 
              expanded={expanded} // ContentPanel might still use this for internal <Collapse>
              activeTab={activeTab} 
              canvasRect={{ left: 0, width: 0 }} // Relative positioning inside
              contentHeight={contentHeight} 
          />
      </Box>
      
      {/* Fixed bottom bar */} 
      <Paper elevation={3} square className={styles.panel} sx={{ zIndex: 1 }}> {/* Ensure bar is behind */} 
        <Box className={styles.panelContent}>
          {/* Left side - Image info */}
          <Box className={styles.leftSection}>
            <Typography variant="caption" className={styles.dimensionsText}>
              {hasImageSelected ? imageDimensions : "No image selected"}
            </Typography>
          </Box>
          
          <Divider orientation="vertical" flexItem className={styles.divider} />
          
          {/* Middle - Buttons */}
          <ButtonGroup variant="text" size="small" className={styles.buttonGroup}>
            <Button 
              startIcon={<RulerIcon fontSize="small" />} 
              onClick={() => handleTabChange(0)} 
              disabled={!isContextActive}
              className={`${styles.tabButton} ${(activeTab === 0 || isFolderSelected && activeTab === null) && expanded ? styles.tabButtonActive : ''}`}
             
            >
              <Typography variant="caption">
                Measurements
              </Typography>
            </Button>
            <Button 
              startIcon={<TaskIcon fontSize="small" />} 
              onClick={() => handleTabChange(1)}
              className={`${styles.tabButton} ${activeTab === 1 && expanded ? styles.tabButtonActive : ''}`}
       
            >
              <Typography variant="caption" >
                Tasks
              </Typography>
            </Button>
            <Button 
              startIcon={<ResultsIcon fontSize="small" />} 
              onClick={() => handleTabChange(2)} 
              disabled={!hasImageSelected}
              className={`${styles.tabButton} ${activeTab === 2 && expanded ? styles.tabButtonActive : ''}`}
            
            >
              <Typography variant="caption">
                Results
              </Typography>
            </Button>
          </ButtonGroup>
          
          <Box className={styles.spacer} />
        </Box>
      </Paper>
    </Box>
  );
};

export default BottomBar;
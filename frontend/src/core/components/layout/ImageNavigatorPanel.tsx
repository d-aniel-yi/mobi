import React, { useState, useEffect, useRef, memo, useCallback, useMemo } from 'react';
import { Box, Typography, Paper, IconButton, Tooltip, TextField } from '@mui/material';
import { useAppSelector } from '@core/hooks/redux';
import { ImageMetadata, Point } from '@app-types/image';
import { useResizeDetector } from 'react-resize-detector';
import FitScreenIcon from '@mui/icons-material/FitScreen';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
// import { Viewport } from '@pages/ImageEditorPage'; // This import is problematic

// Placeholder for Viewport type - should be moved to a shared types file
interface Viewport {
  x: number;
  y: number;
  width: number;
  height: number;
  zoom: number;
}

// Remove existing DragState interface, it will be redefined in ImageNavigatorPanel
// interface DragState {
//   isDragging: boolean;
//   startX: number;
//   startY: number;
//   initialPosition: Point;
// }

interface ImageNavigatorPanelProps {
  canvasViewport: Viewport | null;
  onNavigateRequest: (targetPoint: Point) => void;
  onFitRequest: () => void;
  onZoom100Request: () => void;
  onZoomSetRequest: (scale: number) => void;
  areLabelsGloballyVisible: boolean;
  onToggleLabelsVisibility: () => void;
  // onPanRequest?: (newPosition: Point) => void; // Keep if already there, remove if added by error
}

// --- Internal ViewportOverlay Component ---
interface ViewportOverlayProps {
  currentImage: ImageMetadata;
  canvasViewport: Viewport;
  displayedThumbRect: { top: number; left: number; width: number; height: number };
  isZoomedOut: boolean;
  fitScale: number;
  onNavigateRequest?: (targetPoint: Point) => void;
}

const ViewportOverlay: React.FC<ViewportOverlayProps> = memo(({ 
  currentImage,
  canvasViewport,
  displayedThumbRect,
  isZoomedOut,
  fitScale,
  onNavigateRequest
}) => {
  // Remove drag state and handlers from ViewportOverlay
  // const [dragState, setDragState] = useState<DragState | null>(null);

  if (typeof currentImage.width !== 'number' || typeof currentImage.height !== 'number') {
    return null;
  }
  // Ensure linter knows these are numbers after the check
  const imgWidth: number = currentImage.width;
  const imgHeight: number = currentImage.height;

  const calculateOverlayDimensions = () => {
    if (isZoomedOut) {
      return {
        top: 0,
        left: 0,
        width: displayedThumbRect.width,
        height: displayedThumbRect.height,
        opacity: 0.1 
      };
    } else {
      const scaleX = displayedThumbRect.width / imgWidth; // Use checked imgWidth
      const scaleY = displayedThumbRect.height / imgHeight; // Use checked imgHeight
      const thumbScale = Math.min(scaleX, scaleY);

      return {
        top: displayedThumbRect.top + (canvasViewport.y * thumbScale),
        left: displayedThumbRect.left + (canvasViewport.x * thumbScale),
        width: canvasViewport.width * thumbScale,
        height: canvasViewport.height * thumbScale,
        // Opacity will be static now or controlled by a prop if needed
        opacity: 0.2 
      };
    }
  };

  const dimensions = calculateOverlayDimensions();

  // Remove handleMouseDown, handleMouseMove, handleMouseUp, and associated useEffect for listeners

  console.log('[ViewportOverlay] Props:', { 
    imgW: currentImage.width, 
    imgH: currentImage.height, 
    viewport: canvasViewport, 
    thumbRect: displayedThumbRect,
    isZoomedOut,
    fitScale
  });
  console.log('[ViewportOverlay] Calculated Dimensions:', dimensions);

  // Styling
  const overlayStyle: React.CSSProperties = {
    position: 'absolute',
    top: `${dimensions.top}px`,
    left: `${dimensions.left}px`,
    width: `${dimensions.width}px`,
    height: `${dimensions.height}px`,
    border: '1px solid rgba(255, 0, 0, 0.7)',
    backgroundColor: `rgba(255, 0, 0, ${dimensions.opacity})`,
    // pointerEvents: 'all', // Will be handled by parent or set to 'none' if overlay shouldn't capture mouse events for itself
    pointerEvents: 'none', // Overlay itself should not capture events directly for dragging
    boxSizing: 'border-box',
    // transition: dragState ? 'none' : 'all 0.1s ease-out', 
    transition: 'all 0.1s ease-out', // Static transition
    // cursor: dragState ? 'grabbing' : 'grab'
    cursor: 'default' // Cursor will be managed by the parent dragging container
  };

  // return <Box data-testid="viewport-overlay" sx={overlayStyle} onMouseDown={handleMouseDown} />;
  return <Box data-testid="viewport-overlay" sx={overlayStyle} />;
});
// --- End Internal ViewportOverlay Component ---

// TODO: Replace with a proper configuration value
const BACKEND_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:8000';

// Update the ThumbnailStyle interface to extend CSSProperties
interface ThumbnailStyle extends React.CSSProperties {
  width?: string | number;
  height?: string | number;
  maxWidth?: string | number;
  maxHeight?: string | number;
  objectFit?: 'contain' | 'none';
  transform?: string;
  position?: 'relative' | 'absolute';
  transition?: string;
}

// Constants for drag grace period
const DRAG_GRACE_PERIOD_MS = 200;
const DRAG_GRACE_DISTANCE_PX = 5;

// New Drag State interface for ImageNavigatorPanel
interface NavigatorDragInteractionState {
  mousedownPageX: number;
  mousedownPageY: number;
  mousedownTime: number;
  
  initialCanvasViewport: Viewport;
  isClickOnOverlay: boolean;
  clickOffsetInOverlay?: Point; // Screen offset from overlay's top-left to mousedown point
  
  isActuallyDragging: boolean; // True once grace period is exceeded and movement detected
}

const ImageNavigatorPanel: React.FC<ImageNavigatorPanelProps> = ({
  canvasViewport,
  onNavigateRequest,
  onFitRequest,
  onZoom100Request,
  onZoomSetRequest,
  areLabelsGloballyVisible,
  onToggleLabelsVisibility,
}) => {
  const { currentImage } = useAppSelector(state => state.currentImage);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // --- State for new drag interaction ---
  const [dragInteraction, setDragInteraction] = useState<NavigatorDragInteractionState | null>(null);

  // --- Refs for throttling navigation requests ---
  const animationFrameRequestRef = useRef<number | null>(null);
  const lastNavigationRequestArgsRef = useRef<Point | null>(null);

  // --- Resize Detector for the container --- 
  const {
    width: containerWidth,
    height: containerHeight,
    ref: resizeDetectorRef
  } = useResizeDetector({
    handleHeight: true,
    handleWidth: true,
    refreshMode: 'throttle',
    refreshRate: 100,
  });

  // Calculate display dimensions based on zoom state
  const displayDimensions = useMemo(() => {
    if (!currentImage?.width || !currentImage?.height || !containerWidth || !containerHeight || !canvasViewport) {
      return null;
    }

    // Calculate container and image aspect ratios
    const containerAspect = containerWidth / containerHeight;
    const imageAspect = currentImage.width / currentImage.height;

    // Calculate fit dimensions (when image perfectly fits container)
    let fitWidth: number;
    let fitHeight: number;

    if (containerAspect > imageAspect) {
      // Container is wider than image - fit to height
      fitHeight = containerHeight;
      fitWidth = containerHeight * imageAspect;
    } else {
      // Container is taller than image - fit to width
      fitWidth = containerWidth;
      fitHeight = containerWidth / imageAspect;
    }

    // Calculate the fit scale (scale at which image perfectly fits)
    const fitScale = fitWidth / currentImage.width;

    // Calculate the scale factor (how much smaller than "fit" the image should be)
    const scaleFactor = canvasViewport.zoom / fitScale;

    // Calculate actual display dimensions
    const displayWidth = fitWidth * scaleFactor;
    const displayHeight = fitHeight * scaleFactor;

    // Calculate position to center the image
    const left = (containerWidth - displayWidth) / 2;
    const top = (containerHeight - displayHeight) / 2;

    return {
      fitWidth,
      fitHeight,
      fitScale,
      scaleFactor,
      displayWidth,
      displayHeight,
      left,
      top,
      // isZoomedOut: scaleFactor < 1
      // Force isZoomedOut to false to prevent the navigator thumbnail from scaling down.
      // The thumbnail should always be fitted to the navigator panel.
      isZoomedOut: false
    };
  }, [currentImage, containerWidth, containerHeight, canvasViewport]);

  // State to store the actual displayed size and position of the thumbnail
  const [displayedThumbRect, setDisplayedThumbRect] = useState<{ 
    top: number; 
    left: number; 
    width: number; 
    height: number; 
  } | null>(null);

  // Calculate thumbnail style based on zoom state
  const thumbnailStyle = useMemo((): ThumbnailStyle => {
    if (!currentImage?.width || !currentImage?.height || !canvasViewport || !containerWidth || !containerHeight) {
      return {
        maxWidth: '100%',
        maxHeight: '100%',
        objectFit: 'contain',
        display: 'block'
      };
    }

    // Store dimensions after type check
    const imageWidth: number = currentImage.width;
    const imageHeight: number = currentImage.height;

    // Add explicit check for displayDimensions before use, even if theoretically covered by deps
    if (!displayDimensions) {
      // This case should ideally not be hit if deps are correct and guards above are met
      // but provides safety for the linter and runtime.
      return {
        maxWidth: '100%',
        maxHeight: '100%',
        objectFit: 'contain',
        display: 'block' 
      };
    }

    if (displayDimensions.isZoomedOut) {
      // When zoomed out:
      // 1. Scale the image according to the current zoom level
      // 2. Position it relative to the container based on pan position
      const scaledWidth = imageWidth * canvasViewport.zoom;
      const scaledHeight = imageHeight * canvasViewport.zoom;
      
      // Calculate position to match main canvas
      const offsetX = -canvasViewport.x * canvasViewport.zoom;
      const offsetY = -canvasViewport.y * canvasViewport.zoom;

      // Center the scaled image
      const centerX = (containerWidth - scaledWidth) / 2;
      const centerY = (containerHeight - scaledHeight) / 2;

      return {
        width: scaledWidth,
        height: scaledHeight,
        objectFit: 'none',
        position: 'absolute',
        transform: `translate(${centerX + offsetX}px, ${centerY + offsetY}px)`,
        transition: 'all 0.1s ease-out',
        display: 'block'
      };
    } else {
      // When zoomed in, fit the image to the navigator window
      return {
        maxWidth: '100%',
        maxHeight: '100%',
        objectFit: 'contain',
        transition: 'all 0.1s ease-out',
        display: 'block'
      };
    }
  }, [currentImage, canvasViewport, containerWidth, containerHeight, displayDimensions]);

  // Update the measurement function to handle new positioning
  const updateDisplayedThumbRect = useCallback(() => {
    if (imgRef.current && resizeDetectorRef.current) {
      console.log('[Navigator] updateDisplayedThumbRect: Measuring...'); // Log start
      const imgRect = imgRef.current.getBoundingClientRect();
      const containerRect = resizeDetectorRef.current.getBoundingClientRect();
      
      if (imgRect.width > 0 && imgRect.height > 0) {
        const newRect = {
          top: imgRect.top - containerRect.top,
          left: imgRect.left - containerRect.left,
          width: imgRect.width,
          height: imgRect.height,
        };
        console.log('[Navigator] updateDisplayedThumbRect: Setting new rect:', newRect);
        setDisplayedThumbRect(newRect);
      } else {
        console.log('[Navigator] updateDisplayedThumbRect: Resetting rect (zero size).');
        setDisplayedThumbRect(null);
      }
    } else {
      console.log('[Navigator] updateDisplayedThumbRect: Resetting rect (refs missing).');
      setDisplayedThumbRect(null);
    }
  }, [resizeDetectorRef]);

  // Add effect to update measurements when zoom state changes
  useEffect(() => {
    updateDisplayedThumbRect();
  }, [displayDimensions, updateDisplayedThumbRect]);

  // --- New MouseDown Handler for the entire navigator area ---
  const handleNavigatorMouseDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!resizeDetectorRef.current || !currentImage || !currentImage.width || !currentImage.height || !canvasViewport || !containerWidth || !containerHeight || !displayedThumbRect || !displayDimensions) {
      console.log('[Navigator Mousedown] Aborted: Missing crucial data');
      return;
    }
    event.preventDefault(); // Prevent default browser drag/text selection

    const mousedownPageX = event.clientX;
    const mousedownPageY = event.clientY;
    const mousedownTime = Date.now();

    const overlayElement = imgRef.current?.nextElementSibling as HTMLElement | null; // Assuming ViewportOverlay is the immediate next sibling
    let isClickOnOverlay = false;
    let clickOffsetInOverlay: Point | undefined = undefined;

    if (overlayElement && overlayElement.dataset.testid === 'viewport-overlay') {
      const overlayRect = overlayElement.getBoundingClientRect();
      if (
        mousedownPageX >= overlayRect.left &&
        mousedownPageX <= overlayRect.right &&
        mousedownPageY >= overlayRect.top &&
        mousedownPageY <= overlayRect.bottom
      ) {
        isClickOnOverlay = true;
        clickOffsetInOverlay = {
          x: mousedownPageX - overlayRect.left,
          y: mousedownPageY - overlayRect.top,
        };
      }
    }

    if (!isClickOnOverlay && onNavigateRequest) {
      // Click on background: Immediately center the viewport
      const containerRect = resizeDetectorRef.current.getBoundingClientRect();
      const clickX_container = mousedownPageX - containerRect.left;
      const clickY_container = mousedownPageY - containerRect.top;

      let targetX: number, targetY: number; // These will be the center of the new viewport

      // Unified logic for calculating target based on click relative to displayed thumbnail
      const clickX_relative_to_thumb_actual_display = clickX_container - displayedThumbRect.left;
      const clickY_relative_to_thumb_actual_display = clickY_container - displayedThumbRect.top;

      if (displayDimensions.isZoomedOut) {
        // When zoomed out, the thumbnail is scaled by canvasViewport.zoom directly
        // and its full width/height corresponds to currentImage.width/height in image space.
        // The displayedThumbRect.width IS scaledWidth (currentImage.width * canvasViewport.zoom)
        targetX = clickX_relative_to_thumb_actual_display / canvasViewport.zoom;
        targetY = clickY_relative_to_thumb_actual_display / canvasViewport.zoom;
      } else { // Zoomed-in logic (thumbnail is fitted, then viewport overlay is drawn on it)
        // The thumbScale here is the ratio of displayed thumb dim to full image dim
        const scaleX = displayedThumbRect.width / currentImage.width;
        const scaleY = displayedThumbRect.height / currentImage.height;
        const thumbScale = Math.min(scaleX, scaleY); // This is scale of thumb relative to original image

        targetX = clickX_relative_to_thumb_actual_display / thumbScale;
        targetY = clickY_relative_to_thumb_actual_display / thumbScale;
      }
      
      console.log('[Navigator Mousedown] Background click, centering on:', { targetX, targetY });
      onNavigateRequest({ x: targetX, y: targetY });
    }
    
    setDragInteraction({
      mousedownPageX,
      mousedownPageY,
      mousedownTime,
      initialCanvasViewport: { ...canvasViewport }, // Deep copy
      isClickOnOverlay,
      clickOffsetInOverlay,
      isActuallyDragging: false,
    });

  }, [resizeDetectorRef, currentImage, canvasViewport, containerWidth, containerHeight, displayedThumbRect, displayDimensions, onNavigateRequest]);

  // --- Global Mouse Event Handlers for Dragging ---
  const handleDocumentMouseMove = useCallback((event: MouseEvent) => {
    if (!dragInteraction || !currentImage || !canvasViewport || !onNavigateRequest || !displayedThumbRect || !displayDimensions || !containerWidth || !containerHeight || !resizeDetectorRef.current) return;
    if (typeof currentImage.width !== 'number' || typeof currentImage.height !== 'number') return;

    let currentInteractionState = { ...dragInteraction }; // Work with a copy for modification

    const dx = event.clientX - currentInteractionState.mousedownPageX;
    const dy = event.clientY - currentInteractionState.mousedownPageY;

    if (!currentInteractionState.isActuallyDragging) {
      if (Date.now() - currentInteractionState.mousedownTime > DRAG_GRACE_PERIOD_MS || Math.sqrt(dx * dx + dy * dy) > DRAG_GRACE_DISTANCE_PX) {
        // Update state to reflect that dragging has started
        setDragInteraction(prevState => prevState ? { ...prevState, isActuallyDragging: true } : null);
        // Use the updated state for the rest of the function logic. We need to be careful here,
        // as setDragInteraction is async. For immediate use, we can just set a flag or use the new state directly.
        currentInteractionState.isActuallyDragging = true; // Reflect immediately for current execution path
      }
    }

    if (currentInteractionState.isActuallyDragging) {
      let targetViewportCenter: Point;
      const containerRect = resizeDetectorRef.current!.getBoundingClientRect();

      if (currentInteractionState.isClickOnOverlay && currentInteractionState.clickOffsetInOverlay) {
        const mouseX_container = event.clientX - containerRect.left;
        const mouseY_container = event.clientY - containerRect.top;
        const desiredOverlayLeft_container = mouseX_container - currentInteractionState.clickOffsetInOverlay.x;
        const desiredOverlayTop_container = mouseY_container - currentInteractionState.clickOffsetInOverlay.y;
        
        let viewportX_image: number, viewportY_image: number;

        if (displayDimensions.isZoomedOut) {
          const deltaX_image = dx / canvasViewport.zoom;
          const deltaY_image = dy / canvasViewport.zoom;
          viewportX_image = currentInteractionState.initialCanvasViewport.x - deltaX_image;
          viewportY_image = currentInteractionState.initialCanvasViewport.y - deltaY_image;
        } else { 
          // This check is vital and was in the previous linter fix for currentImage.width/height
          if (typeof currentImage.width !== 'number' || typeof currentImage.height !== 'number') return; 

          const scaleX = displayedThumbRect.width / currentImage.width;
          const scaleY = displayedThumbRect.height / currentImage.height;
          const thumbToImageContentScale = Math.min(scaleX, scaleY);

          const overlayTopLeft_relative_to_thumb_display = desiredOverlayLeft_container - displayedThumbRect.left;
          const overlayTopLeft_relative_to_thumb_display_Y = desiredOverlayTop_container - displayedThumbRect.top;
          
          viewportX_image = overlayTopLeft_relative_to_thumb_display / thumbToImageContentScale;
          viewportY_image = overlayTopLeft_relative_to_thumb_display_Y / thumbToImageContentScale;
        }

        const viewportWidth_image = canvasViewport.width;
        const viewportHeight_image = canvasViewport.height;
        targetViewportCenter = {
          x: viewportX_image + viewportWidth_image / 2,
          y: viewportY_image + viewportHeight_image / 2,
        };
      } else { 
        const clickX_container = event.clientX - containerRect.left;
        const clickY_container = event.clientY - containerRect.top;
        const clickX_relative_to_thumb_actual_display = clickX_container - displayedThumbRect.left;
        const clickY_relative_to_thumb_actual_display = clickY_container - displayedThumbRect.top;

        if (displayDimensions.isZoomedOut) {
          targetViewportCenter = {
            x: clickX_relative_to_thumb_actual_display / canvasViewport.zoom,
            y: clickY_relative_to_thumb_actual_display / canvasViewport.zoom,
          };
        } else {
          if (typeof currentImage.width !== 'number' || typeof currentImage.height !== 'number') return; 
          const scaleX = displayedThumbRect.width / currentImage.width;
          const scaleY = displayedThumbRect.height / currentImage.height;
          const thumbScale = Math.min(scaleX, scaleY);
          targetViewportCenter = {
            x: clickX_relative_to_thumb_actual_display / thumbScale,
            y: clickY_relative_to_thumb_actual_display / thumbScale,
          };
        }
      }
      // Instead of direct call, throttle it:
      lastNavigationRequestArgsRef.current = targetViewportCenter;
      // if (throttleTimerRef.current) {
      //   clearTimeout(throttleTimerRef.current);
      // }
      // throttleTimerRef.current = setTimeout(() => {
      //   if (lastNavigationRequestArgsRef.current && onNavigateRequest) {
      //     onNavigateRequest(lastNavigationRequestArgsRef.current);
      //   }
      // }, THROTTLE_NAVIGATION_MS);

      // Use requestAnimationFrame for smoother updates
      if (animationFrameRequestRef.current) {
        cancelAnimationFrame(animationFrameRequestRef.current);
      }
      animationFrameRequestRef.current = requestAnimationFrame(() => {
        if (lastNavigationRequestArgsRef.current && onNavigateRequest) {
          onNavigateRequest(lastNavigationRequestArgsRef.current);
          // lastNavigationRequestArgsRef.current = null; // Optionally clear after send, or rely on mouseup
        }
        animationFrameRequestRef.current = null; // Clear ref after execution
      });
    }
  }, [dragInteraction, currentImage, canvasViewport, onNavigateRequest, displayedThumbRect, displayDimensions, containerWidth, containerHeight, resizeDetectorRef, setDragInteraction]);

  const handleDocumentMouseUp = useCallback((event: MouseEvent) => {
    if (!dragInteraction || !currentImage || !canvasViewport || !onNavigateRequest || !displayedThumbRect || !displayDimensions || !containerWidth || !containerHeight || !resizeDetectorRef.current) {
      setDragInteraction(null);
      return;
    }
    if (typeof currentImage.width !== 'number' || typeof currentImage.height !== 'number') {
      setDragInteraction(null);
      return;
    }

    // Clear any pending throttled navigation call (now requestAnimationFrame)
    // if (throttleTimerRef.current) {
    //   clearTimeout(throttleTimerRef.current);
    //   throttleTimerRef.current = null;
    // }
    if (animationFrameRequestRef.current) {
      cancelAnimationFrame(animationFrameRequestRef.current);
      animationFrameRequestRef.current = null;
    }

    const localDragInteraction = dragInteraction; 
    setDragInteraction(null); 

    if (localDragInteraction.isActuallyDragging) {
      // If a drag actually occurred, ensure the last intended position is navigated to
      if (lastNavigationRequestArgsRef.current) {
        onNavigateRequest(lastNavigationRequestArgsRef.current);
        lastNavigationRequestArgsRef.current = null; // Clear after sending
      }
    } else { // This was a click
      if (localDragInteraction.isClickOnOverlay) {
        const containerRect = resizeDetectorRef.current!.getBoundingClientRect();
        const clickX_container = localDragInteraction.mousedownPageX - containerRect.left;
        const clickY_container = localDragInteraction.mousedownPageY - containerRect.top;
        const clickX_relative_to_thumb_actual_display = clickX_container - displayedThumbRect.left;
        const clickY_relative_to_thumb_actual_display = clickY_container - displayedThumbRect.top;
        
        let targetCenter: Point;
        if (displayDimensions.isZoomedOut) {
          targetCenter = {
            x: clickX_relative_to_thumb_actual_display / canvasViewport.zoom,
            y: clickY_relative_to_thumb_actual_display / canvasViewport.zoom,
          };
        } else {
          if (typeof currentImage.width !== 'number' || typeof currentImage.height !== 'number') return;
          const scaleX = displayedThumbRect.width / currentImage.width;
          const scaleY = displayedThumbRect.height / currentImage.height;
          const thumbScale = Math.min(scaleX, scaleY);
          targetCenter = {
            x: clickX_relative_to_thumb_actual_display / thumbScale,
            y: clickY_relative_to_thumb_actual_display / thumbScale,
          };
        }
        onNavigateRequest(targetCenter);
      } 
    }
    // Ensure lastNavigationRequestArgsRef is cleared if not used by drag
    if (lastNavigationRequestArgsRef.current && !localDragInteraction.isActuallyDragging) {
        lastNavigationRequestArgsRef.current = null;
    }
  }, [dragInteraction, currentImage, canvasViewport, onNavigateRequest, displayedThumbRect, displayDimensions, containerWidth, containerHeight, resizeDetectorRef, setDragInteraction]);

  useEffect(() => {
    if (dragInteraction) {
      document.addEventListener('mousemove', handleDocumentMouseMove);
      document.addEventListener('mouseup', handleDocumentMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleDocumentMouseMove);
        document.removeEventListener('mouseup', handleDocumentMouseUp);
        // Clean up throttle timer if drag ends unexpectedly or component unmounts during drag
        // if (throttleTimerRef.current) {
        //   clearTimeout(throttleTimerRef.current);
        //   throttleTimerRef.current = null;
        // }
        if (animationFrameRequestRef.current) {
          cancelAnimationFrame(animationFrameRequestRef.current);
          animationFrameRequestRef.current = null;
        }
        // It might also be good to clear lastNavigationRequestArgsRef.current here
        lastNavigationRequestArgsRef.current = null; // Clear on drag end / cleanup
      };
    }
  // Add handleDocumentMouseMove and handleDocumentMouseUp to useEffect deps
  }, [dragInteraction, handleDocumentMouseMove, handleDocumentMouseUp]);

  // --- Local State for Zoom Input --- 
  const [zoomInput, setZoomInput] = useState<string>('--');

  // Effect to update input when viewport zoom changes externally
  useEffect(() => {
    if (canvasViewport) {
      const percent = (canvasViewport.zoom * 100).toFixed(0);
      setZoomInput(percent);
    } else {
      setZoomInput('--');
    }
  }, [canvasViewport?.zoom]);

  // --- Handlers for Zoom Input --- 
  const handleZoomInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setZoomInput(event.target.value);
  };

  const commitZoom = () => {
    if (!onZoomSetRequest) return;

    const parsedPercent = parseInt(zoomInput, 10);
    if (!isNaN(parsedPercent) && parsedPercent >= 1 && parsedPercent <= 1000) {
      const newScale = parsedPercent / 100;
      console.log(`[Navigator] Committing zoom: ${parsedPercent}% (Scale: ${newScale})`);
      onZoomSetRequest(newScale);
      // Input will update via useEffect when canvasViewport.zoom changes
    } else {
      console.log("[Navigator] Invalid zoom input, resetting.");
      // Reset input to current actual zoom if invalid
      const currentPercent = canvasViewport ? (canvasViewport.zoom * 100).toFixed(0) : '--';
      setZoomInput(currentPercent);
    }
  };

  const handleZoomInputCommit = () => {
    commitZoom();
  };

  const handleZoomInputKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      commitZoom();
      // Optionally blur the input
      (event.target as HTMLInputElement).blur(); 
    }
    if (event.key === 'Escape') {
       // Reset input to current actual zoom on Escape
      const currentPercent = canvasViewport ? (canvasViewport.zoom * 100).toFixed(0) : '--';
      setZoomInput(currentPercent);
      (event.target as HTMLInputElement).blur(); 
    }
  };
  // --- End Zoom Input Handlers --- 

  // Calculate zoom percentage string
  // const zoomPercent = canvasViewport ? (canvasViewport.zoom * 100).toFixed(0) : '--'; // Replaced by input

  return (
    <Paper sx={{ height: '100%', p: 0, display: 'flex', flexDirection: 'column', overflow: 'auto' }} elevation={0}>
      {/* Custom Header REMOVED from here */}
      
      {/* The Box that was previously here for the original header (now display:none) is also REMOVED */}

      <Box 
        ref={resizeDetectorRef} 
        onMouseDown={handleNavigatorMouseDown}
        sx={{ 
          flexGrow: 1, 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          overflow: 'hidden', 
          position: 'relative',
          cursor: dragInteraction && dragInteraction.isActuallyDragging ? 'grabbing' : (dragInteraction?.isClickOnOverlay ? 'grab' : 'pointer'),
          bgcolor: 'action.hover',
          p: 1 // Adding padding to the content area if the main Paper had p:0
        }}
      >
        {currentImage && currentImage.thumbnail_path ? (
          (() => {
            const fullThumbnailUrl = `${BACKEND_URL}${currentImage.thumbnail_path}`;
            return (
              <img
                ref={imgRef}
                src={fullThumbnailUrl}
                alt={`Thumbnail for ${currentImage.original_filename || 'current image'}`}
                style={thumbnailStyle}
                onLoad={updateDisplayedThumbRect}
                draggable="false" // Prevent native image dragging
                onDragStart={(e) => e.preventDefault()} // Further ensure drag prevention
              />
            );
          })()
        ) : (
          <Typography variant="caption" color="text.secondary">
            (No image selected)
          </Typography>
        )}

        {/* Conditionally render the dedicated overlay component */}
        {currentImage &&
          canvasViewport && 
          displayedThumbRect && 
          displayDimensions && (
            <ViewportOverlay 
              currentImage={currentImage} 
              canvasViewport={canvasViewport} 
              displayedThumbRect={displayedThumbRect}
              isZoomedOut={displayDimensions.isZoomedOut}
              fitScale={displayDimensions.fitScale}
              onNavigateRequest={onNavigateRequest}
            />
          )}
      </Box>
      
      <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', p: 1, borderTop: 1, borderColor: 'divider' }}> {/* Added p:1 and borderTop */}
        <Box sx={{display: 'flex', alignItems: 'center'}}>
          <Typography variant="caption" sx={{ mr: 0.5, color: 'text.secondary' }}>
            Zoom:
          </Typography>
          <TextField
            value={zoomInput}
            onChange={handleZoomInputChange}
            onBlur={handleZoomInputCommit}
            onKeyDown={handleZoomInputKeyDown}
            size="small"
            variant="outlined"
            disabled={!onZoomSetRequest}
            inputProps={{ 
              style: { textAlign: 'right', paddingRight: '2px' },
              maxLength: 4,
            }}
            sx={{
              width: '50px',
              mr: 0.5,
              '& .MuiOutlinedInput-root': {
                paddingRight: '1px',
                height: '28px',
              },
              '& .MuiInputBase-input': {
                 padding: '4px 0px 4px 8px',
                 fontSize: '0.8rem',
              }
            }}
            InputProps={{
               endAdornment: (
                  <Typography variant="caption" sx={{ ml: 0, mr: '4px', color: 'text.secondary' }}>
                    %
                  </Typography>
               ),
            }}
          />
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
          <Tooltip title={areLabelsGloballyVisible ? "Hide Labels" : "Show Labels"}>
            <span>
              <IconButton size="small" onClick={onToggleLabelsVisibility}>
                {areLabelsGloballyVisible ? <VisibilityIcon fontSize="inherit" /> : <VisibilityOffIcon fontSize="inherit" />}
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Fit Image">
            <span> {/* Span needed for Tooltip when button is disabled */} 
              <IconButton size="small" onClick={onFitRequest} disabled={!onFitRequest}>
                <FitScreenIcon fontSize="inherit" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Zoom to 100%">
             <span> {/* Span needed for Tooltip when button is disabled */} 
              <IconButton size="small" onClick={onZoom100Request} disabled={!onZoom100Request}>
                <CenterFocusStrongIcon fontSize="inherit" />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      </Box>
    </Paper>
  );
};

export default ImageNavigatorPanel; 
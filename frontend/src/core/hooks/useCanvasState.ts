import { useState, useCallback, useRef, useEffect, useMemo, MutableRefObject } from 'react';
import { Point } from '@app-types/image';
interface CanvasState {
  position: {
    x: number;
    y: number;
  };
  scale: number;
  isDragging: boolean;
  canvasSize: {
    width: number;
    height: number;
  };
  cursor: string;
}
interface UseCanvasStateOptions {
  onDebugInfoUpdate?: (info: {
    clickX: number;
    clickY: number;
    canvasX: number;
    canvasY: number;
  } | null) => void;
}
export function useCanvasState(options: UseCanvasStateOptions = {}) {
  // Canvas transform state
  const [position, setPosition] = useState({
    x: 0,
    y: 0
  });
  const [scale, setScale] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [canvasSize, setCanvasSize] = useState({
    width: 0,
    height: 0
  });
  const [cursor, setCursor] = useState('default');

  // Store the initial fit scale to use as minimum zoom level
  const [initialFitScale, setInitialFitScale] = useState<number | null>(null);

  // Define the overlap threshold for panning limits
  const PAN_OVERLAP_THRESHOLD = 100; // pixels, increased for more restrictive panning

  // Refs
  const containerRef: MutableRefObject<HTMLDivElement | null> = useRef(null);
  const imageCanvasRef = useRef<HTMLCanvasElement>(null);
  const measurementCanvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const svgGroupRef = useRef<SVGGElement>(null);
  const startDragPosRef = useRef({
    mouseX: 0,
    mouseY: 0,
    posX: 0,
    posY: 0
  });

  // Calculate the optimal scale needed to fit the image in the container
  const calculateFitScale = useCallback(() => {
    if (!containerRef.current || !canvasSize.width || !canvasSize.height) return 1;
    const container = containerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    // Determine which dimension of the image is largest relative to the container
    const imageAspectRatio = canvasSize.width / canvasSize.height;
    const containerAspectRatio = containerWidth / containerHeight;
    let scale;
    if (imageAspectRatio > containerAspectRatio) {
      // Image is wider (relative to container) - fit to width
      scale = containerWidth / canvasSize.width;
    } else {
      // Image is taller (relative to container) - fit to height
      scale = containerHeight / canvasSize.height;
    }

    // If calculated scale would enlarge the image (> 1), return 1 instead
    return scale > 1 ? 1 : scale;
  }, [canvasSize.width, canvasSize.height]);

  // Calculate the minimum scale based on initial fit scale
  const calculateMinScale = useCallback(() => {
    // Allow zooming out to 10% of fit scale, or 0.05 absolute minimum
    return Math.max(0.05, calculateFitScale() * 0.1);
  }, [calculateFitScale]);

  // Ensure position stays within bounds to prevent background visibility
  const constrainPosition = useCallback((newPosition: {
    x: number;
    y: number;
  }, currentScale: number) => {
    if (!containerRef.current || !canvasSize.width || !canvasSize.height) return newPosition;
    const container = containerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    // Calculate the scaled image dimensions
    const scaledWidth = canvasSize.width * currentScale;
    const scaledHeight = canvasSize.height * currentScale;

    let constrainedX = newPosition.x;
    let constrainedY = newPosition.y;

    // Apply new panning limits
    const maxXValue = containerWidth - PAN_OVERLAP_THRESHOLD;
    const minXValue = -scaledWidth + PAN_OVERLAP_THRESHOLD;
    const maxYValue = containerHeight - PAN_OVERLAP_THRESHOLD;
    const minYValue = -scaledHeight + PAN_OVERLAP_THRESHOLD;

    if (scaledWidth > PAN_OVERLAP_THRESHOLD) {
      constrainedX = Math.max(minXValue, Math.min(newPosition.x, maxXValue));
    } else {
      // If image width is less than threshold, keep it fully visible or centered
      // For now, keep it within bounds of the container.
      constrainedX = Math.max(0, Math.min(newPosition.x, containerWidth - scaledWidth));
    }

    if (scaledHeight > PAN_OVERLAP_THRESHOLD) {
      constrainedY = Math.max(minYValue, Math.min(newPosition.y, maxYValue));
    } else {
      // If image height is less than threshold, keep it fully visible or centered
      constrainedY = Math.max(0, Math.min(newPosition.y, containerHeight - scaledHeight));
    }
    
    return { x: constrainedX, y: constrainedY };

  }, [canvasSize.width, canvasSize.height]);

  // Convert screen coordinates to canvas coordinates
  const getCanvasCoordinates = useCallback((e: React.MouseEvent<HTMLDivElement> | {
    clientX: number;
    clientY: number;
  }): Point => {
    const container = containerRef.current;
    if (!container) return {
      x: 0,
      y: 0
    };
    const rect = container.getBoundingClientRect();
    // Use clientX/Y as it's available in both types of 'e'
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Convert container coords to canvas coords (considering transform)
    const canvasX = (mouseX - position.x) / scale;
    const canvasY = (mouseY - position.y) / scale;
    if (options.onDebugInfoUpdate) {
      options.onDebugInfoUpdate({
        clickX: mouseX,
        clickY: mouseY,
        canvasX: parseFloat(canvasX.toFixed(1)),
        canvasY: parseFloat(canvasY.toFixed(1))
      });
    }
    return {
      x: canvasX,
      y: canvasY
    };
  }, [position, scale, options]);

  // Convert canvas coordinates to screen coordinates
  const getScreenCoordinates = useCallback((canvasPoint: Point): Point => {
    return {
      x: canvasPoint.x * scale + position.x,
      y: canvasPoint.y * scale + position.y
    };
  }, [position, scale]);

  // Calculate center position for the image
  const calculateCenterPosition = useCallback((imageScale: number) => {
    if (!containerRef.current || !canvasSize.width || !canvasSize.height) {
      return {
        x: 0,
        y: 0
      };
    }
    const container = containerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    // Calculate the scaled image dimensions
    const scaledWidth = canvasSize.width * imageScale;
    const scaledHeight = canvasSize.height * imageScale;

    // Center the image in the container
    const x = (containerWidth - scaledWidth) / 2;
    const y = (containerHeight - scaledHeight) / 2;
    return {
      x,
      y
    };
  }, [canvasSize.width, canvasSize.height]);

  // Fit image to container
  const fitImageToContainer = useCallback(() => {
    if (!containerRef.current || !canvasSize.width || !canvasSize.height) return;

    // Determine the optimal scale
    const fitScale = calculateFitScale();
    // Store this as the initial fit scale if not already set
    if (initialFitScale === null) {
      setInitialFitScale(fitScale);
    }

    // Calculate center position for this scale
    const container = containerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    // Calculate the scaled image dimensions
    const scaledWidth = canvasSize.width * fitScale;
    const scaledHeight = canvasSize.height * fitScale;

    // Center the image in the container
    const x = (containerWidth - scaledWidth) / 2;
    const y = (containerHeight - scaledHeight) / 2;
    // Set both scale and position in the same render cycle by using a function update
    setScale(fitScale);
    setPosition({
      x,
      y
    });
  }, [canvasSize.width, canvasSize.height, calculateFitScale, initialFitScale]);

  // Reset image state when loading a new image
  const resetImageState = useCallback(() => {
    // Reset the initial fit scale
    setInitialFitScale(null);
    // Reset position and scale
    setPosition({
      x: 0,
      y: 0
    });
    setScale(1);
  }, []);

  // Effect to recalculate minimum scale when container is resized
  useEffect(() => {
    const handleResize = () => {
      // Recalculate the current fit scale
      const newFitScale = calculateFitScale();

      // Update the initial fit scale if container dimensions change significantly
      if (initialFitScale !== null && Math.abs(newFitScale - initialFitScale) / initialFitScale > 0.05) {
        setInitialFitScale(newFitScale);

        // If current scale is less than new minimum, update it
        if (scale < newFitScale) {
          setScale(newFitScale);

          // Recenter the image with the new scale
          const centerPos = calculateCenterPosition(newFitScale);
          setPosition(centerPos);
        }
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [calculateFitScale, initialFitScale, scale, calculateCenterPosition]);

  // Helper to check if image is smaller than container
  const isImageSmallerThanContainer = useCallback((scaleToCheck: number) => {
    if (!containerRef.current || !canvasSize.width || !canvasSize.height) return false;
    const container = containerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;
    const scaledWidth = canvasSize.width * scaleToCheck;
    const scaledHeight = canvasSize.height * scaleToCheck;
    return scaledWidth < containerWidth || scaledHeight < containerHeight;
  }, [canvasSize.width, canvasSize.height]);

  // Check if panning should be enabled
  const isPanningEnabled = useCallback(() => {
    if (!containerRef.current || !canvasSize.width || !canvasSize.height) return false;
    const container = containerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    // Calculate the scaled image dimensions
    const scaledWidth = canvasSize.width * scale;
    const scaledHeight = canvasSize.height * scale;

    // Panning is enabled when the image is larger than the container
    return scaledWidth > containerWidth || scaledHeight > containerHeight;
  }, [canvasSize.width, canvasSize.height, scale]);

  // Check if panning should be enabled in a specific direction
  const isPanningEnabledForAxis = useCallback((axis: 'x' | 'y') => {
    if (!containerRef.current || !canvasSize.width || !canvasSize.height) return false;
    const container = containerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;

    // Calculate the scaled image dimensions
    const scaledWidth = canvasSize.width * scale;
    const scaledHeight = canvasSize.height * scale;

    // Return true only if the image dimension exceeds the container on the requested axis
    return axis === 'x' ? scaledWidth > containerWidth : scaledHeight > containerHeight;
  }, [canvasSize.width, canvasSize.height, scale]);

  // Pan handling
  const startPan = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // Allow panning if an image is loaded (canvasSize has non-zero width/height)
    if (!canvasSize.width || !canvasSize.height) {
      return;
    }
    e.preventDefault();
    setIsDragging(true);
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      startDragPosRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        posX: position.x,
        posY: position.y
      };
    }
    setCursor('grabbing');
  }, [position, canvasSize.width, canvasSize.height]);

  const doPan = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) {
      return;
    }

    // Calculate movement deltas
    const dx = e.clientX - startDragPosRef.current.mouseX;
    const dy = e.clientY - startDragPosRef.current.mouseY;

    // Calculate new position directly using deltas
    const newX = startDragPosRef.current.posX + dx;
    const newY = startDragPosRef.current.posY + dy;

    // Apply constraints to keep image within bounds
    const constrainedPosition = constrainPosition({
      x: newX,
      y: newY
    }, scale);
    setPosition(constrainedPosition);
  }, [isDragging, scale, constrainPosition, position.x, position.y]);

  const endPan = useCallback(() => {
    setIsDragging(false);
    setCursor('grab');
  }, []);

  // Zoom handling
  const handleZoom = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Determine zoom direction and factor
    const isZoomingIn = e.deltaY < 0;
    const zoomFactor = 0.1; // 10% zoom per step

    // Calculate new scale
    const newScale = isZoomingIn ? scale * (1 + zoomFactor) : scale * (1 - zoomFactor);

    // Calculate min/max scale constraints
    const minScale = calculateMinScale();
    const maxScale = 10.0;

    // Apply scale constraints
    const constrainedScale = Math.min(Math.max(newScale, minScale), maxScale);

    // Get the canvas point under the mouse cursor
    const canvasPointX = (mouseX - position.x) / scale;
    const canvasPointY = (mouseY - position.y) / scale;

    // Calculate where this point would be after scaling (mouse-based position)
    const scaledX = mouseX - canvasPointX * constrainedScale;
    const scaledY = mouseY - canvasPointY * constrainedScale;

    // Calculate centered position at the new scale
    const centeredPosition = calculateCenterPosition(constrainedScale);
    let newPosition;

    // If zooming out and very close to minimum scale, start transitioning to center
    if (!isZoomingIn && constrainedScale <= minScale * 1.5) {
      if (constrainedScale === minScale) {
        // At minimum scale, fully center
        newPosition = centeredPosition;
      } else {
        // Calculate how close we are to minimum scale as a percentage (0-1)
        const transitionProgress = 1 - (constrainedScale - minScale) / (minScale * 0.5);

        // Blend between cursor-based position and centered position
        newPosition = {
          x: scaledX * (1 - transitionProgress) + centeredPosition.x * transitionProgress,
          y: scaledY * (1 - transitionProgress) + centeredPosition.y * transitionProgress
        };
      }
    } else {
      // Normal zooming with cursor as the focus point
      newPosition = {
        x: scaledX,
        y: scaledY
      };
    }

    // Update the scale immediately
    setScale(constrainedScale);

    // Apply position constraints and update position
    const constrainedPosition = constrainPosition(newPosition, constrainedScale);

    // Then update position 
    setPosition(constrainedPosition);
  }, [position, scale, calculateMinScale, calculateCenterPosition, constrainPosition]);

  // Update SVG transform when scale or position changes
  useEffect(() => {
    if (svgGroupRef.current) {
      svgGroupRef.current.setAttribute('transform', `translate(${position.x}, ${position.y}) scale(${scale})`);
    }
    const container = containerRef.current;
    const svgElement = svgRef.current;
    if (container && svgElement) {
      svgElement.setAttribute('width', `${container.clientWidth}`);
      svgElement.setAttribute('height', `${container.clientHeight}`);
    }
  }, [scale, position]);

  // Reset view to fit the image
  const resetView = useCallback(() => {
    fitImageToContainer();
  }, [fitImageToContainer]);

  // Set the zoom to 100%
  const setZoom100Percent = useCallback(() => {
    setScale(1); // Set scale to 1 (100%)

    // Center the image at 100% zoom
    const centerPos = calculateCenterPosition(1);
    setPosition(centerPos);
  }, [calculateCenterPosition]);

  // Set scale and center if image is smaller than container
  const setScaleAndMaybeCenter = useCallback((newScale: number) => {
    setScale((prevScale) => {
      // Use the new scale for calculations
      if (isImageSmallerThanContainer(newScale)) {
        const centerPos = calculateCenterPosition(newScale);
        setPosition(centerPos);
      }
      return newScale;
    });
  }, [isImageSmallerThanContainer, calculateCenterPosition, setPosition]);

  // Improve the memoized return value
  return useMemo(() => ({
    // State
    position,
    scale,
    isDragging,
    canvasSize,
    cursor,
    // Setters
    setPosition,
    setScale: setScaleAndMaybeCenter,
    setCanvasSize,
    setCursor,
    // Refs
    containerRef,
    imageCanvasRef,
    measurementCanvasRef,
    svgRef,
    svgGroupRef,
    // Methods
    getCanvasCoordinates,
    getScreenCoordinates,
    fitImageToContainer,
    startPan,
    doPan,
    endPan,
    handleZoom,
    calculateMinScale,
    calculateFitScale,
    constrainPosition,
    isPanningEnabled,
    isPanningEnabledForAxis,
    resetView,
    setZoom100Percent,
    calculateCenterPosition,
    resetImageState
  }), [position, scale, isDragging, canvasSize, cursor, getCanvasCoordinates, getScreenCoordinates, fitImageToContainer, startPan, doPan, endPan, handleZoom, calculateMinScale, calculateFitScale, constrainPosition, isPanningEnabled, isPanningEnabledForAxis, resetView, setZoom100Percent, calculateCenterPosition, resetImageState]);
}
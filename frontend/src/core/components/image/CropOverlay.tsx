import React, { useContext, useState, useRef, useEffect } from 'react';
import { CropToolContext } from '@core/context/CropToolContext';

// Helper type for tracking which handle is being dragged
type DragHandle = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'top' | 'right' | 'bottom' | 'left' | 'main' | null;

const CropOverlay: React.FC = () => {
  const { cropParams, setCropParams, imageSizeForCrop, currentFitScale } = useContext(CropToolContext);
  
  // State to track which handle is being dragged
  const [activeDragHandle, setActiveDragHandle] = useState<DragHandle>(null);
  
  // Use refs to store drag start positions
  const dragStartRef = useRef<{ x: number; y: number; cropX: number; cropY: number; cropWidth: number; cropHeight: number } | null>(null);
  
  // State and Ref to track Shift key press
  const [isShiftDown, setIsShiftDown] = useState(false);
  const isShiftDownRef = useRef(isShiftDown);
  useEffect(() => {
      isShiftDownRef.current = isShiftDown;
  }, [isShiftDown]);

  // Effect to add/remove global keyboard listeners for Shift key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift' && !isShiftDownRef.current) {
        setIsShiftDown(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setIsShiftDown(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Cleanup function
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      // Ensure shift state is reset if component unmounts while key is down
      if (isShiftDownRef.current) {
          setIsShiftDown(false);
      }
    };
  }, []); // Empty dependency array ensures this runs only once on mount/unmount

  // Move the useEffect hook here, before any conditional returns
  useEffect(() => {
    if (activeDragHandle && cropParams && imageSizeForCrop && currentFitScale) {
      const handleDocumentMouseMove = (e: MouseEvent) => {
        if (!dragStartRef.current || !currentFitScale) return;

        const start = dragStartRef.current;
        const imgWidth = imageSizeForCrop.width;
        const imgHeight = imageSizeForCrop.height;
        const aspectRatio = start.cropWidth / start.cropHeight;
        const shiftPressed = isShiftDownRef.current; // Get current shift state

        // Calculate the delta in image pixel coordinates
        const deltaX = (e.clientX - start.x) / currentFitScale;
        const deltaY = (e.clientY - start.y) / currentFitScale;

        let newX = cropParams.x;
        let newY = cropParams.y;
        let newWidth = cropParams.width;
        let newHeight = cropParams.height;

        // Calculate potential new dimensions/position based on handle
        switch (activeDragHandle) {
          case 'main':
            newX = start.cropX + deltaX;
            newY = start.cropY + deltaY;
            break;
          case 'topLeft':
            newWidth = start.cropWidth - deltaX;
            newHeight = start.cropHeight - deltaY;
            if (shiftPressed) {
              // Maintain aspect ratio, adjust Y based on X change primarily
              newHeight = newWidth / aspectRatio;
              newX = start.cropX + deltaX; // X changes directly with mouse
              newY = start.cropY + (start.cropHeight - newHeight); // Adjust Y to maintain aspect ratio
            } else {
              newX = start.cropX + deltaX;
              newY = start.cropY + deltaY;
            }
            break;
          case 'topRight':
            newWidth = start.cropWidth + deltaX;
            newHeight = start.cropHeight - deltaY;
             if (shiftPressed) {
              newHeight = newWidth / aspectRatio;
              newX = start.cropX; // X doesn't change from start pos
              newY = start.cropY + (start.cropHeight - newHeight); // Adjust Y based on new height
            } else {
               newX = start.cropX; // X remains same
               newY = start.cropY + deltaY;
            }
            break;
          case 'bottomLeft':
            newWidth = start.cropWidth - deltaX;
            newHeight = start.cropHeight + deltaY;
            if (shiftPressed) {
              newHeight = newWidth / aspectRatio;
              newX = start.cropX + (start.cropWidth - newWidth); // Adjust X based on new width
              newY = start.cropY; // Y doesn't change from start pos
            } else {
              newX = start.cropX + deltaX;
              newY = start.cropY; // Y remains same
            }
            break;
          case 'bottomRight':
            newWidth = start.cropWidth + deltaX;
            newHeight = start.cropHeight + deltaY;
            if (shiftPressed) {
              newHeight = newWidth / aspectRatio;
              newX = start.cropX; // X doesn't change
              newY = start.cropY; // Y doesn't change
            } else {
               newX = start.cropX; // X remains same
               newY = start.cropY; // Y remains same
            }
            break;
          case 'top':
            newHeight = start.cropHeight - deltaY;
            if (shiftPressed) {
                newWidth = newHeight * aspectRatio;
                newX = start.cropX + (start.cropWidth - newWidth) / 2; // Center adjust X
                newY = start.cropY + deltaY; // Y changes directly
            } else {
                newX = start.cropX; // X remains same
                newY = start.cropY + deltaY;
                newWidth = start.cropWidth; // Width remains same
            }
            break;
          case 'right':
            newWidth = start.cropWidth + deltaX;
            if (shiftPressed) {
                newHeight = newWidth / aspectRatio;
                newX = start.cropX; // X remains same
                newY = start.cropY + (start.cropHeight - newHeight) / 2; // Center adjust Y
            } else {
                newX = start.cropX; // X remains same
                newY = start.cropY; // Y remains same
                newHeight = start.cropHeight; // Height remains same
            }
            break;
          case 'bottom':
            newHeight = start.cropHeight + deltaY;
             if (shiftPressed) {
                newWidth = newHeight * aspectRatio;
                newX = start.cropX + (start.cropWidth - newWidth) / 2; // Center adjust X
                newY = start.cropY; // Y remains same
            } else {
                newX = start.cropX; // X remains same
                newY = start.cropY; // Y remains same
                newWidth = start.cropWidth; // Width remains same
            }
            break;
          case 'left':
            newWidth = start.cropWidth - deltaX;
            if (shiftPressed) {
                newHeight = newWidth / aspectRatio;
                newX = start.cropX + deltaX; // X changes directly
                newY = start.cropY + (start.cropHeight - newHeight) / 2; // Center adjust Y
            } else {
                newX = start.cropX + deltaX;
                newY = start.cropY; // Y remains same
                newHeight = start.cropHeight; // Height remains same
            }
            break;
        }

        // Apply Clamping (same logic as before)
        newWidth = Math.max(1, newWidth);
        newHeight = Math.max(1, newHeight);
        newX = Math.max(0, newX);
        newY = Math.max(0, newY);
        if (newX + newWidth > imgWidth) {
            newWidth = imgWidth - newX;
            newWidth = Math.max(1, newWidth);
            // If aspect ratio locked, re-adjust height and potentially Y
            if (shiftPressed && activeDragHandle !== 'main' && activeDragHandle !== 'top' && activeDragHandle !== 'bottom') {
                const adjustedHeight = newWidth / aspectRatio;
                if (activeDragHandle === 'topLeft' || activeDragHandle === 'topRight') {
                    newY = newY + (newHeight - adjustedHeight); // Adjust Y from top
                }
                newHeight = Math.max(1, adjustedHeight);
            }
        }
        if (newY + newHeight > imgHeight) {
            newHeight = imgHeight - newY;
            newHeight = Math.max(1, newHeight);
            // If aspect ratio locked, re-adjust width and potentially X
            if (shiftPressed && activeDragHandle !== 'main' && activeDragHandle !== 'left' && activeDragHandle !== 'right') {
                const adjustedWidth = newHeight * aspectRatio;
                 if (activeDragHandle === 'topLeft' || activeDragHandle === 'bottomLeft') {
                    newX = newX + (newWidth - adjustedWidth); // Adjust X from left
                }
                newWidth = Math.max(1, adjustedWidth);
            }
        }
        if (newX + newWidth > imgWidth) {
            newX = imgWidth - newWidth;
        }
        if (newY + newHeight > imgHeight) {
            newY = imgHeight - newHeight;
        }
        newX = Math.max(0, newX);
        newY = Math.max(0, newY);
        // Ensure width/height didn't become invalid after position adjustments
        newWidth = Math.max(1, newWidth);
        newHeight = Math.max(1, newHeight);

        // Update the crop parameters if they changed
        if (newX !== cropParams.x || newY !== cropParams.y || newWidth !== cropParams.width || newHeight !== cropParams.height) {
          setCropParams({ x: newX, y: newY, width: newWidth, height: newHeight });
        }
      };
      
      const handleDocumentMouseUp = () => {
        setActiveDragHandle(null);
        dragStartRef.current = null;
      };
      
      // Add event listeners to the document
      document.addEventListener('mousemove', handleDocumentMouseMove);
      document.addEventListener('mouseup', handleDocumentMouseUp);
      
      // Remove event listeners when component unmounts or drag ends
      return () => {
        document.removeEventListener('mousemove', handleDocumentMouseMove);
        document.removeEventListener('mouseup', handleDocumentMouseUp);
      };
    }
  }, [activeDragHandle, cropParams, setCropParams, imageSizeForCrop, currentFitScale]);

  // If any of the context values are null, render nothing
  if (!cropParams || !imageSizeForCrop || !currentFitScale) return null;
  
  // Function to handle the start of dragging
  const handleMouseDown = (e: React.MouseEvent, handle: DragHandle) => {
    e.preventDefault();
    e.stopPropagation(); // Prevent event from bubbling to canvas
    setActiveDragHandle(handle);
    
    // Save the starting positions
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      cropX: cropParams.x,
      cropY: cropParams.y,
      cropWidth: cropParams.width,
      cropHeight: cropParams.height
    };
  };
  
  // Handle size for corner handles (scaled with the zoom level)
  const handleSize = 8 / currentFitScale;
  const edgeHandleSize = 6 / currentFitScale;
  
  // Create cursor styles based on handle positions
  const getCursorStyle = (handle: DragHandle): React.CSSProperties => {
    switch (handle) {
      case 'topLeft':
      case 'bottomRight':
        return { cursor: 'nwse-resize' };
      case 'topRight':
      case 'bottomLeft':
        return { cursor: 'nesw-resize' };
      case 'top':
      case 'bottom':
        return { cursor: 'ns-resize' };
      case 'left':
      case 'right':
        return { cursor: 'ew-resize' };
      case 'main':
        return { cursor: 'move' };
      default:
        return {};
    }
  };
  
  // Mask path for darkening the area outside the crop region
  const maskPath = `
    M0,0 H${imageSizeForCrop.width} V${imageSizeForCrop.height} H0 V0 Z
    M${cropParams.x},${cropParams.y} 
    V${cropParams.y + cropParams.height} 
    H${cropParams.x + cropParams.width} 
    V${cropParams.y} 
    H${cropParams.x} Z
  `;
  
  return (
    <>
      {/* Overlay to darken area outside the crop */}
      <path 
        d={maskPath} 
        fill="black" 
        fillRule="evenodd" 
        opacity="0.5" 
        pointerEvents="none"
      />
      
      {/* Invisible rectangle for dragging the inner area - still useful */}
      {/* Use a very slightly visible fill for better event capture reliability */}
      <rect
        x={cropParams.x}
        y={cropParams.y}
        width={cropParams.width}
        height={cropParams.height}
        fill="rgba(0,0,0,0.001)" // Use barely visible fill instead of transparent
        style={getCursorStyle('main')}
        onMouseDown={(e) => handleMouseDown(e, 'main')} 
      />

      {/* Main crop rectangle outline (visible border) */}
      <rect
        x={cropParams.x}
        y={cropParams.y}
        width={cropParams.width}
        height={cropParams.height}
        fill="none"
        stroke="white"
        strokeWidth={1.5 / currentFitScale}
        style={getCursorStyle('main')} // Restore cursor style
        onMouseDown={(e) => handleMouseDown(e, 'main')} // Restore mouse down handler
      />
      
      {/* Corner handles */}
      <rect 
        x={cropParams.x - handleSize / 2} 
        y={cropParams.y - handleSize / 2}
        width={handleSize} 
        height={handleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('topLeft')}
        onMouseDown={(e) => handleMouseDown(e, 'topLeft')}
      />
      <rect 
        x={cropParams.x + cropParams.width - handleSize / 2} 
        y={cropParams.y - handleSize / 2}
        width={handleSize} 
        height={handleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('topRight')}
        onMouseDown={(e) => handleMouseDown(e, 'topRight')}
      />
      <rect 
        x={cropParams.x - handleSize / 2} 
        y={cropParams.y + cropParams.height - handleSize / 2}
        width={handleSize} 
        height={handleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('bottomLeft')}
        onMouseDown={(e) => handleMouseDown(e, 'bottomLeft')}
      />
      <rect 
        x={cropParams.x + cropParams.width - handleSize / 2} 
        y={cropParams.y + cropParams.height - handleSize / 2}
        width={handleSize} 
        height={handleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('bottomRight')}
        onMouseDown={(e) => handleMouseDown(e, 'bottomRight')}
      />
      
      {/* Edge handles */}
      <rect 
        x={cropParams.x + cropParams.width / 2 - edgeHandleSize / 2} 
        y={cropParams.y - edgeHandleSize / 2}
        width={edgeHandleSize} 
        height={edgeHandleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('top')}
        onMouseDown={(e) => handleMouseDown(e, 'top')}
      />
      <rect 
        x={cropParams.x + cropParams.width - edgeHandleSize / 2} 
        y={cropParams.y + cropParams.height / 2 - edgeHandleSize / 2}
        width={edgeHandleSize} 
        height={edgeHandleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('right')}
        onMouseDown={(e) => handleMouseDown(e, 'right')}
      />
      <rect 
        x={cropParams.x + cropParams.width / 2 - edgeHandleSize / 2} 
        y={cropParams.y + cropParams.height - edgeHandleSize / 2}
        width={edgeHandleSize} 
        height={edgeHandleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('bottom')}
        onMouseDown={(e) => handleMouseDown(e, 'bottom')}
      />
      <rect 
        x={cropParams.x - edgeHandleSize / 2} 
        y={cropParams.y + cropParams.height / 2 - edgeHandleSize / 2}
        width={edgeHandleSize} 
        height={edgeHandleSize} 
        fill="white" 
        stroke="black" 
        strokeWidth={1 / currentFitScale} 
        style={getCursorStyle('left')}
        onMouseDown={(e) => handleMouseDown(e, 'left')}
      />
      
      {/* Guides (optional) - display rule-of-thirds guidelines */}
      <line 
        x1={cropParams.x + cropParams.width / 3} 
        y1={cropParams.y} 
        x2={cropParams.x + cropParams.width / 3} 
        y2={cropParams.y + cropParams.height} 
        stroke="rgba(255,255,255,0.5)" 
        strokeWidth={0.5 / currentFitScale} 
        strokeDasharray={`${4 / currentFitScale},${2 / currentFitScale}`}
        pointerEvents="none"
      />
      <line 
        x1={cropParams.x + 2 * cropParams.width / 3} 
        y1={cropParams.y} 
        x2={cropParams.x + 2 * cropParams.width / 3} 
        y2={cropParams.y + cropParams.height} 
        stroke="rgba(255,255,255,0.5)" 
        strokeWidth={0.5 / currentFitScale} 
        strokeDasharray={`${4 / currentFitScale},${2 / currentFitScale}`}
        pointerEvents="none"
      />
      <line 
        x1={cropParams.x} 
        y1={cropParams.y + cropParams.height / 3} 
        x2={cropParams.x + cropParams.width} 
        y2={cropParams.y + cropParams.height / 3} 
        stroke="rgba(255,255,255,0.5)" 
        strokeWidth={0.5 / currentFitScale} 
        strokeDasharray={`${4 / currentFitScale},${2 / currentFitScale}`}
        pointerEvents="none"
      />
      <line 
        x1={cropParams.x} 
        y1={cropParams.y + 2 * cropParams.height / 3} 
        x2={cropParams.x + cropParams.width} 
        y2={cropParams.y + 2 * cropParams.height / 3} 
        stroke="rgba(255,255,255,0.5)" 
        strokeWidth={0.5 / currentFitScale} 
        strokeDasharray={`${4 / currentFitScale},${2 / currentFitScale}`}
        pointerEvents="none"
      />
    </>
  );
};

export default CropOverlay; 
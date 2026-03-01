import React, { useCallback, RefObject, MutableRefObject, Dispatch, SetStateAction } from 'react';
import { Point, Size } from '@app-types/image';
import { BoundingBox, getMeasurementBoundingBox, doRectanglesIntersect, doesPolygonIntersectRectangle, isPointInRectangle, getLockedAxisPoint, calculateInteractivePointPosition } from '@core/utils/geometry';
import { Measurement, SelectedPointInfo, Selection, BoxSelection } from '@app-types/measurement';
import { ToolType } from '@core/components/image/MeasurementEventHandler'; // Re-use ToolType if applicable
import { SamPrompt } from '@core/components/image/ImageCanvas'; // Import SamPrompt type
import { CropParams } from '@core/context/CropToolContext'; // Added CropParams

const MIN_POINT_DISTANCE_THRESHOLD_PX = 5;

// Define hook dependencies more precisely
interface CanvasStateHook {
  getCanvasCoordinates: (e: React.MouseEvent<Element> | MouseEvent | WheelEvent) => Point;
  containerRef: RefObject<HTMLDivElement | null>; // Keep RefObject for read-only access in hook
  isDragging: boolean;
  startPan: (e: React.MouseEvent<HTMLDivElement>) => void; // Use specific element type
  doPan: (e: React.MouseEvent<HTMLDivElement>) => void;   // Use specific element type
  endPan: () => void;
  handleZoom: (e: React.WheelEvent<HTMLDivElement>) => void; // Use specific element type
  scale: number; // Add the scale property
}

interface MeasurementToolsHook {
  activeSelection: Selection;
  setActiveSelection: (selection: Selection) => void;
  isDrawingInteraction: boolean;
  points: Point[];
  findNearbyPoint: (e: React.MouseEvent<HTMLDivElement>) => SelectedPointInfo | null;
  updateMultiDragPositions: (currentMousePos: Point) => void;
  finishMultiDrag: () => void;
  optimisticPositions: Map<string, Point[]> | null;
  setPoints: React.Dispatch<React.SetStateAction<Point[]>>;
  setIsDrawingInteraction: (isDrawing: boolean) => void;
  resetDrawingState: () => void;
  setTempPoint: (rawMousePoint: Point | null, potentialSnapPoint: Point | null) => void;
  finalizeAndCreateMeasurement: (points: Point[]) => void;
  findSnapPoint: (
    eventOrCoords: React.MouseEvent<HTMLDivElement> | { clientX: number; clientY: number },
    snapRadius: number, 
    isSnappingEnabled: boolean,
    overrideCanvasPoint?: Point,
    axisLock?: { dir: 'horizontal' | 'vertical'; value: number }
  ) => Point | null;
  setHoveredPointInfo: (info: SelectedPointInfo | null) => void;
  setSelectedPointInfo: (info: SelectedPointInfo | null) => void;
  setEditedMeasurement: (measurement: Measurement | null) => void;
  isDraggingPoint: boolean;
  getTempPoint: () => Point | null;
  isSelectingBox: boolean;
  updateBoxSelection: (start: Point, end: Point) => void;
  finishEditingMeasurement: () => void;
}

interface SelectionContextHook {
  selectedMeasurementIds: string[];
  selectSingleMeasurement: (id: string) => void;
  toggleMeasurementSelection: (id: string) => void;
  clearMeasurementSelection: () => void;
  setMultipleMeasurements: (ids: string[]) => void;
}

interface CalibrationWorkflowHook {
    completeCalibrationDrawing: (points: Point[]) => void;
}

interface UseCanvasEventHandlersProps {
  activeTool: ToolType;
  canvasState: CanvasStateHook;
  measurementTools: MeasurementToolsHook;
  selectionContext: SelectionContextHook;
  calibrationWorkflow: CalibrationWorkflowHook;
  measurements: Measurement[];
  isShiftKeyPressedRef: RefObject<boolean>; // Keep as RefObject if only read here
  multiDragJustFinishedRef: MutableRefObject<boolean>; // Needs to be mutable
  snapRadius: number;
  // Callbacks passed from ImageCanvas
  onStartPointDrag: (pointInfo: SelectedPointInfo, startCoords: Point) => void;
  onDragPoint: (currentCoords: Point, e: React.MouseEvent<HTMLDivElement>) => void;
  onEndPointDrag: () => void;
  onCompleteMeasurement: (points: Point[], toolType: string) => void;
  onAddPoint: (point: Point) => void;
  onUpdateTempPoint: (rawMousePoint: Point | null, potentialSnapPoint: Point | null) => void;
  onStartDrawing: () => void;
  onEndDrawing: () => void;
  onSetHoveredPoint: (info: SelectedPointInfo | null) => void;
  onClearSelection: () => void;
  setCurrentMouseSvgPos: (pos: Point | null) => void;
  onSamToolClick?: (prompt: SamPrompt) => void; // Updated prop type

  // SAM Box Drawing Props
  isDrawingSamBox: boolean;
  setIsDrawingSamBox: Dispatch<SetStateAction<boolean>>;
  samBoxStartPoint: Point | null; // Added for type consistency, though hook might not directly use it
  setSamBoxStartPoint: Dispatch<SetStateAction<Point | null>>;
  samBoxCurrentEndPoint: Point | null; // Added for type consistency
  setSamBoxCurrentEndPoint: Dispatch<SetStateAction<Point | null>>;
  samPromptType: 'point' | 'box'; 

  // New props for crop drawing
  isCropToolActive?: boolean;
  isDrawingNewCrop?: boolean;
  setIsDrawingNewCrop?: (isDrawing: boolean) => void;
  newCropStartRef?: MutableRefObject<Point | null>;
  cropContext?: {
    setCropParams: (params: CropParams | null) => void;
    naturalImageSize: Size; // Natural image size from ImageLoader
  };
}

export const useCanvasEventHandlers = ({
  activeTool,
  canvasState,
  measurementTools,
  selectionContext,
  calibrationWorkflow,
  measurements,
  isShiftKeyPressedRef,
  multiDragJustFinishedRef,
  snapRadius,
  onStartPointDrag,
  onDragPoint,
  onEndPointDrag,
  onCompleteMeasurement,
  onAddPoint,
  onUpdateTempPoint,
  onStartDrawing,
  onEndDrawing,
  onSetHoveredPoint,
  onClearSelection,
  setCurrentMouseSvgPos,
  onSamToolClick,
  // Destructure new SAM props
  isDrawingSamBox,
  setIsDrawingSamBox,
  samBoxStartPoint, 
  setSamBoxStartPoint,
  samBoxCurrentEndPoint,
  setSamBoxCurrentEndPoint,
  samPromptType,
  // Destructure new props with defaults or checks
  isCropToolActive = false,
  isDrawingNewCrop = false,
  setIsDrawingNewCrop = () => {},
  newCropStartRef,
  cropContext,
}: UseCanvasEventHandlersProps) => {
  console.log("[useCanvasEventHandlers] 'scale' in canvasState:", 'scale' in canvasState, "typeof canvasState.scale:", typeof canvasState.scale, "Full canvasState:", canvasState);

    // --- MouseDown Logic ---
    const handleMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        // Log active tool on entry
        const targetTagName = e.target && (e.target as HTMLElement).tagName;
        const svgEventPath = e.nativeEvent.composedPath ? e.nativeEvent.composedPath() : [];
        const svgShapeTags = ['LINE', 'CIRCLE', 'RECT', 'PATH', 'POLYGON', 'POLYLINE', 'G'];
        const isClickOnSvgShape = targetTagName && svgShapeTags.includes(targetTagName.toUpperCase()) || svgEventPath.some(el => el && svgShapeTags.includes((el as any)?.tagName?.toUpperCase?.() || ''));

        if (isClickOnSvgShape && measurementTools.activeSelection.type === 'multi-drag') {
          e.stopPropagation();
          e.preventDefault();
          return;
        }

        const currentCoords = canvasState.getCanvasCoordinates(e);
        const hoveredInfo = measurementTools.findNearbyPoint(e);

        console.log("[handleMouseDown] hoveredInfo from findNearbyPoint:", JSON.stringify(hoveredInfo)); // Log hoveredInfo

        // Handle new crop region drawing
        if (isCropToolActive && !measurementTools.isDrawingInteraction && !measurementTools.isDraggingPoint && !canvasState.isDragging) {
          if (cropContext && newCropStartRef && cropContext.setCropParams && setIsDrawingNewCrop) {
            if (e.button !== 0) return; // Only proceed for left clicks when drawing new crop

            e.preventDefault(); // Prevent text selection or other default browser actions
            newCropStartRef.current = { ...currentCoords };
            setIsDrawingNewCrop(true);
            cropContext.setCropParams({ x: currentCoords.x, y: currentCoords.y, width: 1, height: 1 });
            return; // Exit early, we've handled this mousedown for starting crop draw
          }
        }

        // Tool: Select
        if (activeTool === 'select') {
            if (hoveredInfo) {
                console.log("[handleMouseDown] hoveredInfo is TRUTHY, will call onStartPointDrag."); // Log if hoveredInfo is truthy
                // Clicked on a measurement point or figure
                canvasState.containerRef.current?.focus({ preventScroll: true });

                const isClickOnMultiSelectionMember = selectionContext.selectedMeasurementIds.length > 1 && selectionContext.selectedMeasurementIds.includes(hoveredInfo.measurementId);

                if (isClickOnMultiSelectionMember) {
                    // --- Start Multi-Drag ---
                    const initialPositions = new Map<string, Point[]>();
                    selectionContext.selectedMeasurementIds.forEach(id => {
                        const measurement = measurements.find(m => m.id === id);
                        if (measurement) {
                            const pointsToUse = measurementTools.optimisticPositions?.get(id) ?? measurement.points;
                            initialPositions.set(id, [...pointsToUse]);
                        }
                    });

                    if (initialPositions.size > 0) {
                        measurementTools.setActiveSelection({ type: 'multi-drag', startMousePos: currentCoords, initialPositions });
                    } else {
                        console.warn("[useCanvasEventHandlers:MouseDown] Multi-drag start failed: No initial positions.");
                        measurementTools.setActiveSelection({ type: 'none' });
                    }
                } else {
                    // --- Start Single Selection / Single Drag ---
                    onStartPointDrag(hoveredInfo, currentCoords);
                }
            } else {
                // --- Start Box Selection --- (Click on background)
                console.log("[handleMouseDown] hoveredInfo is FALSY, starting box selection."); // Log if hoveredInfo is falsy
                e.preventDefault();
                e.stopPropagation();
                selectionContext.clearMeasurementSelection();
                measurementTools.setActiveSelection({ type: 'box', start: currentCoords, end: currentCoords });
                canvasState.containerRef.current?.focus({ preventScroll: true });
            }
        }
        // Tool: Pan
        else if (activeTool === 'pan') {
            canvasState.startPan(e);
        }
        // Tool: Crop
        else if (activeTool === 'crop') {
            e.stopPropagation();
        }
        // --- SAM Polygon Tool Click / Box Draw Start ---
        else if (activeTool === 'samPolygon') {
            const currentCoords = canvasState.getCanvasCoordinates(e); // Already available
            if (samPromptType === 'box') {
                setIsDrawingSamBox(true);
                setSamBoxStartPoint(currentCoords);
                setSamBoxCurrentEndPoint(currentCoords);
                measurementTools.setHoveredPointInfo(null); 
                measurementTools.resetDrawingState(); 
                selectionContext.clearMeasurementSelection();
            } else if (samPromptType === 'point' && onSamToolClick) {
                onSamToolClick({type: 'point', x: currentCoords.x, y: currentCoords.y });
            }
            e.preventDefault();
            e.stopPropagation();
        }
        // Other Measurement/Drawing Tools
        else {
            onClearSelection();
            measurementTools.setActiveSelection({ type: 'none' });

            const isDrawingTool = ['distance', 'angle', 'area', 'polygon', 'path', 'edge_path', 'rectangle'].includes(activeTool);
            const isCalibrationTool = activeTool === 'calibrate';
            const isAngleTool = activeTool === 'angle';
            const isDistanceTool = activeTool === 'distance';
            const isCountTool = activeTool === 'count';
            const isRectangleTool = activeTool === 'rectangle';

            // Prevent default browser behavior (like text selection) when initiating or continuing a drawing action.
            if (isDrawingTool || isCalibrationTool) {
                e.preventDefault();
            }

            // --- Handle starting a new measurement or adding points --- 

            if (measurementTools.isDrawingInteraction) {
                 // --- ADDING 2nd/3rd+ POINT --- 
                 if (isRectangleTool && measurementTools.points.length === 1) {
                     // This is the second click for the rectangle tool
                     const p1 = measurementTools.points[0];
                     const p2 = currentCoords; // No snapping for the second point of a rectangle for simplicity
                     const rectPoints: Point[] = [
                         p1,
                         { x: p2.x, y: p1.y },
                         p2,
                         { x: p1.x, y: p2.y }
                     ];
                     onCompleteMeasurement(rectPoints, activeTool);
                     onEndDrawing(); // Reset state
                 } else if (!isRectangleTool) { // Existing logic for other tools
                     const snapPoint = measurementTools.findSnapPoint(e, snapRadius, true) as Point | null;

                     const currentPoints = measurementTools.points;
                     const lastPoint = currentPoints[currentPoints.length - 1];

                     const snapRadiusToUse = snapRadius; // Use the global snapRadius passed to the hook

                     const pointToAdd = calculateInteractivePointPosition({
                         orthoReferencePoint: lastPoint,
                         rawMousePoint: currentCoords, // Pass the raw mouse coordinate
                         initialSnapPoint: snapPoint,
                         isOrthoLockActive: isShiftKeyPressedRef.current ?? false,
                         performRefinedSnap: (pointToSnapFrom: Point) => {
                             const dir = Math.abs(pointToSnapFrom.x - lastPoint.x) > Math.abs(pointToSnapFrom.y - lastPoint.y) ? 'horizontal' : 'vertical';
                             const axisLock = { dir, value: dir === 'horizontal' ? lastPoint.y : lastPoint.x } as const;
                             return measurementTools.findSnapPoint(
                                 { clientX: 0, clientY: 0 },
                                 snapRadiusToUse,
                                 true,
                                 pointToSnapFrom,
                                 axisLock
                             );
                         }
                     });
                     const newPoints = [...currentPoints, pointToAdd];

                     // --- Check for COMPLETION on this click --- 
                     let isMeasurementComplete = false;
                     if (isCalibrationTool && newPoints.length === 2) {
                         calibrationWorkflow.completeCalibrationDrawing(newPoints);
                         isMeasurementComplete = true;
                     } else if (isDistanceTool && newPoints.length === 2) {
                         onCompleteMeasurement(newPoints, activeTool);
                         isMeasurementComplete = true;
                     } else if (isAngleTool && newPoints.length === 3) {
                         onCompleteMeasurement(newPoints, activeTool);
                         isMeasurementComplete = true;
                     }

                     // --- Finalize state based on completion --- 
                     if (isMeasurementComplete) {
                         onEndDrawing(); // Resets points, tempPoint, isDrawingInteraction
                     } else {
                         // If not complete, just add the point and update temp point
                         // Proximity Check
                         if (currentPoints.length > 0) {
                             const lastPoint = currentPoints[currentPoints.length - 1];
                             const dx = pointToAdd.x - lastPoint.x;
                             const dy = pointToAdd.y - lastPoint.y;
                             const distanceSquared = dx * dx + dy * dy;
                             const scale = canvasState.scale;
                             const thresholdCanvas = MIN_POINT_DISTANCE_THRESHOLD_PX / scale;

                             if (distanceSquared < thresholdCanvas * thresholdCanvas) {
                                 console.log("Point too close to the last point. Not adding.");
                                 // Optionally, still update temp point for visual feedback without adding
                                 // onUpdateTempPoint(currentCoords, measurementTools.findSnapPoint(e, snapRadius, true));
                                 return; // Skip adding the point and updating temp point
                             }
                         }
                         onAddPoint(pointToAdd);
                         const latestSnapPoint = measurementTools.findSnapPoint(e, snapRadius, true); // Re-check snap for temp point based on actual added point
                         onUpdateTempPoint(currentCoords, latestSnapPoint);
                     }
                 }
            } else {
                 // --- STARTING a NEW drawing interaction (1st point) --- 
                 // For the first point, no proximity check is needed.
                 const pointToAdd = currentCoords;
                 if (isCalibrationTool || isDrawingTool) {
                    canvasState.containerRef.current?.focus({ preventScroll: true });
                    onStartDrawing();
                    onAddPoint(pointToAdd);
                    onUpdateTempPoint(currentCoords, null);
                 } else if (isCountTool) {
                     // Complete count measurement on first click
                     onCompleteMeasurement([currentCoords], activeTool);
                     // No need to call onStartDrawing/onEndDrawing for count
                 }
                 // Handle zoom in/out clicks if needed (might be better handled by onClick in parent)
            }
        }
    }, [
        activeTool,
        canvasState,
        measurementTools,
        selectionContext,
        measurements,
        onStartPointDrag,
        onClearSelection,
        onStartDrawing,
        onAddPoint,
        onUpdateTempPoint,
        onCompleteMeasurement,
        onEndDrawing,
        isShiftKeyPressedRef,
        onSamToolClick,
        calibrationWorkflow,
        isCropToolActive,
        isDrawingNewCrop,
        setIsDrawingNewCrop,
        newCropStartRef,
        cropContext,
    ]);

    // --- MouseMove Logic ---
    const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        const currentCoords = canvasState.getCanvasCoordinates(e);
        const selection = measurementTools.activeSelection;

        console.log("[handleMouseMove] Active selection type:", selection?.type, "Full selection:", JSON.stringify(selection)); // Log active selection

        // SAM Box Drawing Update
        if (isDrawingSamBox && activeTool === 'samPolygon' && samPromptType === 'box') {
            setSamBoxCurrentEndPoint(currentCoords);
            e.preventDefault();
            return; // Prevent other mouse move logic
        }

        // Update SVG position state for potential use (e.g., clipboard)
        setCurrentMouseSvgPos(currentCoords);

        // --- Dragging Modes ---
        switch (selection.type) {
          case 'multi-drag':
            measurementTools.updateMultiDragPositions(currentCoords);
            e.preventDefault(); // Prevent text selection during drag
            return; // Don't process other handlers
          case 'box':
            measurementTools.setActiveSelection({ ...selection, end: currentCoords });
            e.preventDefault();
            return;
          case 'point':
          case 'figure':
          case 'resizeHandle':
            onDragPoint(currentCoords, e); // Pass event for snapping (onDragPoint will handle type)
            e.preventDefault();
            return;
        }

        // --- Panning ---
        if (activeTool === 'pan' && canvasState.isDragging) {
            canvasState.doPan(e);
            e.preventDefault();
            return;
        }

        // --- Drawing Interaction ---
        if (measurementTools.isDrawingInteraction) {
            const snapPoint = measurementTools.findSnapPoint(e, snapRadius, true) as Point | null;
            onUpdateTempPoint(currentCoords, snapPoint);
            e.preventDefault();
        }
        // --- Hover Effects (Select Tool) ---
        else if (activeTool === 'select') {
             const hoveredInfo = measurementTools.findNearbyPoint(e);
             onSetHoveredPoint(hoveredInfo); // Update hover state via callback
        } else {
             // Clear hover state if not in select mode or drawing
             onSetHoveredPoint(null);
        }

        if (isDrawingNewCrop && newCropStartRef?.current && cropContext?.setCropParams && cropContext.naturalImageSize) {
          e.preventDefault();
          const startPoint = newCropStartRef.current;
          const imgWidth = cropContext.naturalImageSize.width;
          const imgHeight = cropContext.naturalImageSize.height;

          if(imgWidth <= 0 || imgHeight <= 0) return; // Don't draw if image dimensions are invalid

          let newX = Math.min(startPoint.x, currentCoords.x);
          let newY = Math.min(startPoint.y, currentCoords.y);
          let newWidth = Math.abs(startPoint.x - currentCoords.x);
          let newHeight = Math.abs(startPoint.y - currentCoords.y);

          // Clamp to image boundaries
          newX = Math.max(0, newX);
          newY = Math.max(0, newY);
          newWidth = Math.min(newWidth, imgWidth - newX);
          newHeight = Math.min(newHeight, imgHeight - newY);
          newWidth = Math.max(1, newWidth); 
          newHeight = Math.max(1, newHeight);

          cropContext.setCropParams({ x: newX, y: newY, width: newWidth, height: newHeight });
          return; 
        }

    }, [
        canvasState, // Needs getCanvasCoordinates, isDragging, doPan
        measurementTools, // Needs activeSelection, setActiveSelection, updateMultiDragPositions, isDrawingInteraction, findSnapPoint, findNearbyPoint
        onDragPoint,
        onUpdateTempPoint,
        onSetHoveredPoint,
        setCurrentMouseSvgPos,
        activeTool,
        isDrawingNewCrop,
        newCropStartRef,
        cropContext,
    ]);

    // --- MouseUp Logic ---
    const handleMouseUp = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        // Log active selection type on entry
        const selection = measurementTools.activeSelection;
        const currentCoords = canvasState.getCanvasCoordinates(e); // Get coords needed for some cases

        // SAM Box Drawing End
        if (isDrawingSamBox && activeTool === 'samPolygon' && samPromptType === 'box') {
            setIsDrawingSamBox(false);
            if (samBoxStartPoint && currentCoords && onSamToolClick) {
                const boxPrompt: SamPrompt = {
                    type: 'box',
                    x_min: Math.min(samBoxStartPoint.x, currentCoords.x),
                    y_min: Math.min(samBoxStartPoint.y, currentCoords.y),
                    x_max: Math.max(samBoxStartPoint.x, currentCoords.x),
                    y_max: Math.max(samBoxStartPoint.y, currentCoords.y),
                };
                onSamToolClick(boxPrompt);
            }
            setSamBoxStartPoint(null);
            setSamBoxCurrentEndPoint(null);
            e.preventDefault();
            e.stopPropagation();
            return; // Prevent other mouse up logic if we just finished a SAM box
        }

        // --- Finalize Drags ---
        switch (selection.type) {
          case 'multi-drag':
            console.log('[EventHandlers.handleMouseUp] Case: multi-drag');
            multiDragJustFinishedRef.current = true;
            
            console.log('[EventHandlers.handleMouseUp] About to call measurementTools.finishMultiDrag for multi-drag.');
            measurementTools.finishMultiDrag(); 
            
            setTimeout(() => { multiDragJustFinishedRef.current = false; }, 10); 
            break;
          case 'point':
          case 'figure':
          case 'resizeHandle':
            console.log(`[EventHandlers.handleMouseUp] Case: ${selection.type} drag. About to call onEndPointDrag.`);
            onEndPointDrag(); // Callback handles persistence and state cleanup
            break;
          case 'box':
            console.log('[EventHandlers.handleMouseUp] Case: box selection');
            // --- Finalize Box Selection ---
            const boxSelection = selection as BoxSelection;
            if (boxSelection.start && boxSelection.end) {
                // Check for degenerate box (simple click)
                const width = Math.abs(boxSelection.start.x - boxSelection.end.x);
                const height = Math.abs(boxSelection.start.y - boxSelection.end.y);
                const MIN_BOX_SIZE = 3; // Define a minimum size to prevent selection on single clicks

                if (width > MIN_BOX_SIZE || height > MIN_BOX_SIZE) {
                    const selectionRect: BoundingBox = {
                        minX: Math.min(boxSelection.start.x, boxSelection.end.x),
                        minY: Math.min(boxSelection.start.y, boxSelection.end.y),
                        maxX: Math.max(boxSelection.start.x, boxSelection.end.x),
                        maxY: Math.max(boxSelection.start.y, boxSelection.end.y)
                    };

                    const intersectingIds = measurements.filter(m => {
                        if (m.measurement_type === 'interval_region') {
                            return false; // Exclude interval_region from box selection
                        }
                        const measurementBBox = getMeasurementBoundingBox(m);
                        if (!measurementBBox || !doRectanglesIntersect(selectionRect, measurementBBox)) {
                            return false;
                        }
                        // Precise checks (similar to original ImageCanvas logic)
                        switch (m.measurement_type) {
                            case 'polygon':
                            case 'path':
                            case 'area':
                                return doesPolygonIntersectRectangle(m.points, selectionRect);
                            case 'distance':
                            case 'angle':
                            case 'calibrate':
                            case 'edge_path':
                                if (m.points.length < 1) return false;
                                if (m.points.length === 1) return isPointInRectangle(m.points[0], selectionRect);
                                for (let i = 0; i < m.points.length - 1; i++) {
                                    if (doesPolygonIntersectRectangle([m.points[i], m.points[i+1]], selectionRect)) {
                                        return true;
                                    }
                                }
                                if (m.points.some(p => isPointInRectangle(p, selectionRect))) return true;
                                return false;
                            case 'diameter': return true;
                            case 'count': return isPointInRectangle(m.points[0], selectionRect);
                            default: return true;
                        }
                    }).map(m => m.id);

                    selectionContext.setMultipleMeasurements(intersectingIds);
                } else {
                     // Box was too small (likely just a click), clear selection
                     selectionContext.clearMeasurementSelection();
                }
            } else {
                 selectionContext.clearMeasurementSelection();
            }
            // Reset box selection state regardless
            measurementTools.setActiveSelection({ type: 'none' });
            break; // End of case 'box'
        }

        // --- Finalize Pan ---
        if (activeTool === 'pan' && canvasState.isDragging) {
            canvasState.endPan();
        }

        // --- Finalize Drawing Click (Single Point Tools) ---
        // Count tool now completes on MouseDown
        // if (activeTool === 'count') {
        //      onCompleteMeasurement([currentCoords], activeTool);
        // }

        if (isDrawingNewCrop && setIsDrawingNewCrop && newCropStartRef) {
          // console.log('[CanvasEvents] Finished drawing new crop area.');
          setIsDrawingNewCrop(false);
          newCropStartRef.current = null;
          // Small crop check will be handled in ImageCanvas.tsx using an effect.
          
          // If a pan was also somehow active (e.g. user releases left then middle), end it.
          if (canvasState.isDragging && e.button === 1) { 
              canvasState.endPan();
          }
          // Crucially, return here to prevent other onMouseUp logic (like completing a measurement)
          // if we were just drawing a crop rectangle.
          return; 
        }

    }, [
        measurementTools, // Needs activeSelection, setActiveSelection, finishMultiDrag
        canvasState, // Needs isDragging, endPan, getCanvasCoordinates
        measurements,
        selectionContext, // Needs setMultipleMeasurements, clearMeasurementSelection
        multiDragJustFinishedRef,
        onEndPointDrag,
        // onCompleteMeasurement, // Removed as count is handled on mousedown
        activeTool,
        isDrawingNewCrop,
        newCropStartRef,
        cropContext,
    ]);

    // --- MouseLeave Logic ---
    const handleMouseLeave = useCallback(() => {
        // Clear hover effects
        onSetHoveredPoint(null);

        // Cancel active interactions cleanly
        const selection = measurementTools.activeSelection;
        switch (selection.type) {
            case 'multi-drag':
                // Revert positions? Or finalize? Let's finalize for now.
                console.warn("Multi-drag finalized on mouse leave.");
                measurementTools.finishMultiDrag(); // Finalize potential changes
                measurementTools.setActiveSelection({ type: 'none' });
                setCurrentMouseSvgPos(null);
                break;
            case 'point':
            case 'figure':
                // Finalize single drag
                 console.warn("Single drag finalized on mouse leave.");
                onEndPointDrag(); // Handles state cleanup internally
                break;
            case 'box':
                // Cancel box selection
                measurementTools.setActiveSelection({ type: 'none' });
                break;
        }

        // Cancel drawing interaction
        if (measurementTools.isDrawingInteraction) {
            console.warn("Drawing interaction cancelled on mouse leave.");
            onEndDrawing(); // Reset drawing state (clears points, tempPoint)
        }

        // Cancel panning
        if (canvasState.isDragging) {
             console.warn("Panning cancelled on mouse leave.");
            canvasState.endPan();
        }

    }, [
        measurementTools, // Needs activeSelection, setActiveSelection, finishMultiDrag, isDrawingInteraction
        canvasState, // Needs isDragging, endPan
        onSetHoveredPoint,
        onEndPointDrag,
        onEndDrawing,
        setCurrentMouseSvgPos,
    ]);

    // --- DoubleClick Logic ---
    const handleDoubleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
        if (measurementTools.isDrawingInteraction) {
            // Finalize drawing for tools that require it (polygon, path)
            if (['polygon', 'path', 'edge_path', 'area'].includes(activeTool)) {
                // Remove the temporary point added by the last mouse move/down
                const finalPoints = measurementTools.points; // Don't include temp point
                 if (finalPoints.length >= (activeTool === 'polygon' || activeTool === 'area' ? 3 : 2)) { // Minimum points check
                      onCompleteMeasurement(finalPoints, activeTool);
                      onEndDrawing(); // Reset state
                      e.stopPropagation(); // Prevent potential unwanted downstream effects
                 } else {
                      console.warn(`Not enough points to finalize ${activeTool}. Cancelling draw.`);
                      onEndDrawing(); // Cancel draw if not enough points
                 }
            }
        }
        // Potentially add other double-click behaviors if needed
    }, [
        measurementTools, // Needs isDrawingInteraction, points
        activeTool,
        onCompleteMeasurement,
        onEndDrawing,
    ]);

    // --- Wheel Logic ---
    const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
        // Basic zoom functionality - delegates to canvasState's zoom handler
        canvasState.handleZoom(e);
    }, [canvasState]);

    // Return the handlers
    return {
        onMouseDown: handleMouseDown,
        onMouseMove: handleMouseMove,
        onMouseUp: handleMouseUp,
        onMouseLeave: handleMouseLeave,
        onDoubleClick: handleDoubleClick,
        onWheel: handleWheel,
    };
}; 
import React, { useState, useEffect, memo, useMemo, useContext, useRef, useCallback, MutableRefObject, forwardRef, useImperativeHandle } from 'react';
import { Box, Button } from '@mui/material';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { RootState } from '@core/store';
import { ToolContext, useMeasurementSelectionContext } from '@core/components/layout/Layout';
import { SelectedPointInfo } from '@app-types/measurement';
import { Point } from '@app-types/image';
import { 
  Selection, PointSelection, FigureSelection, BoxSelection, 
  Measurement, MeasurementUpdate, RectangleHandleType, ResizeHandleSelection, MeasurementCreate
} from '@app-types/measurement';
import { CropToolContext} from '@core/context/CropToolContext';
import styles from '@core/components/image/ImageCanvas.module.css'; // Import CSS module
import LabelIcon from '@mui/icons-material/Label';
import CircularProgress from '@mui/material/CircularProgress'; // <-- Import CircularProgress
import { useTheme } from '@mui/material/styles';

// Custom hooks
import { useCanvasState } from '@core/hooks/useCanvasState';
import { useImageLoader } from '@core/hooks/useImageLoader';
import { useMeasurementTools } from '@core/hooks/useMeasurementTools';
import { useCalibrationWorkflow } from '@core/hooks/useCalibrationWorkflow';
import { useCanvasEventHandlers } from '@core/hooks/useCanvasEventHandlers';
import { useCropModeManager } from '@core/hooks/useCropModeManager';
import { useCanvasKeyboardShortcuts } from '@core/hooks/useCanvasKeyboardShortcuts';
import { useAlignTool } from '@core/hooks/useAlignTool';

// Components
import SnappingIndicator from '@core/components/image/SnappingIndicator';
import DebugInfoOverlay from '@core/components/image/DebugInfoOverlay';
import CropOverlay from '@core/components/image/CropOverlay';
import ZoomPanControls from '@core/components/image/ZoomPanControls';
import ImageRenderer from '@core/components/image/ImageRenderer';
import MeasurementLayer from '@core/components/image/MeasurementLayer';
import SelectionBoxOverlay from '@core/components/image/SelectionBoxOverlay';
import AlignToolDialog from '@core/components/dialogs/AlignToolDialog';

// Event handling
import { ToolType } from '@core/components/image/MeasurementEventHandler';

// Import actions from the new slices
import {
  createNewMeasurement,
  updateExistingMeasurement,
  updateMeasurement,
  optimizeEdgePathMeasurement,
  recalculateIntervalRegionMeasurement,
  resnapDistanceMeasurement
} from '@core/store/slices/currentImageSlice';

import { useResizeDetector } from 'react-resize-detector';
import { apiBatchUpdateMeasurements } from '@services/api';
import { fetchMeasurementsForImage } from '@core/store/slices/currentImageSlice';
import { recalculateMeasurementValue } from '@core/utils/measurementUtils';
import { calculateInteractivePointPosition, resizeRectangle } from '@core/utils/geometry';

// Add new SAM prompt type for onSamToolClick
export type SamPrompt = 
  | { type: 'point'; x: number; y: number; }
  | { type: 'box'; x_min: number; y_min: number; x_max: number; y_max: number; };

// Define handle type
export interface ImageCanvasHandle {
  centerOnPoint: (targetPoint: Point) => void;
  fitImageToContainer: () => void;
  setZoom100Percent: () => void;
  setScale: (newScale: number) => void;
}

interface ImageCanvasProps {
  activeTool: string; // Keep as string for prop compatibility, cast later
  pathToolMode: 'path' | 'edge_path';
  onCanvasStateChange?: (state: { scale: number; position: Point }) => void;
  onContainerSizeChange?: (size: { width: number; height: number }) => void;
  onImageLoadStateChange?: (loaded: boolean) => void;
  areLabelsGloballyVisible: boolean;
  onSamToolClick?: (prompt: SamPrompt) => void; // <-- Updated prop type
  isSamProcessing?: boolean; // <-- New prop for SAM loading state
}

// Use forwardRef to pass the ref down
const ImageCanvas = forwardRef<ImageCanvasHandle, ImageCanvasProps>((
  {
    activeTool,
    pathToolMode,
    onCanvasStateChange,
    onContainerSizeChange,
    onImageLoadStateChange,
    areLabelsGloballyVisible,
    onSamToolClick,
    isSamProcessing // <-- Destructure new prop
  },
  ref // The ref passed from the parent
) => {
  const dispatch = useAppDispatch();
  const { currentImage, measurements, calibration } = useAppSelector(state => state.currentImage);
  const { selectedMeasurementIds } = useAppSelector(state => state.currentImage); // Get selected IDs
  const isFetchingMeasurements = useAppSelector(state => state.currentImage.isFetchingMeasurements); // Corrected selector
  const theme = useTheme();
  const { applyRotation } = useContext(ToolContext);

  // <<< ADD LOGGING FOR currentImage PROP >>>
  useEffect(() => {
    console.log('[ImageCanvas] useEffect detected change. Current image prop:', currentImage);
  }, [currentImage]);
  // <<< END LOGGING >>>

  useEffect(() => {
    console.log('[ImageCanvas] activeTool prop changed to:', activeTool);
  }, [activeTool]);

  // Redux state - updated to use new slices
  const imageUpdateTimestamp = useAppSelector(state => state.imageList.imageUpdateTimestamp);

  // Context
  const {
    isSnappingEnabled,
    snapRadius,
    samPromptType,
    isDistanceEdgeSnapEnabled
  } = useContext(ToolContext);
  const selectionContext = useMeasurementSelectionContext(); // Get the whole context object
  const { cropParams, setCropParams, imageSizeForCrop, setImageSizeForCrop, currentFitScale, setCurrentFitScale } = useContext(CropToolContext);
  const { labelClasses } = useContext(ToolContext);

  // Refs for saving/restoring view state and tracking previous state
  const savedViewRef = useRef<{ scale: number; position: Point } | null>(null);
  // Ref to track just the previous tool, managed by useCropModeManager
  const previousToolRef = useRef<string | null>(activeTool);

  // State for drawing a new crop region
  const [isDrawingNewCrop, setIsDrawingNewCrop] = useState(false);
  const newCropStartRef = useRef<Point | null>(null);

  // Component State
  const [isShiftKeyPressed, setIsShiftKeyPressed] = useState(false);
  const isShiftKeyPressedRef = useRef(isShiftKeyPressed);
  useEffect(() => {
    isShiftKeyPressedRef.current = isShiftKeyPressed;
  }, [isShiftKeyPressed]);

  // State for Multi-Drag Mouse Position & Last Mouse Pos (still needed for clipboard)
  const [currentMouseSvgPos, setCurrentMouseSvgPos] = useState<Point | null>(null);
  const [lastMouseSvgPos, setLastMouseSvgPos] = useState<Point | null>(null);

  // Debug state
  const [debugInfo, setDebugInfo] = useState<{
    clickX: number;
    clickY: number;
    canvasX: number;
    canvasY: number;
  } | null>(null);

  // State for SAM Box Drawing
  const [isDrawingSamBox, setIsDrawingSamBox] = useState<boolean>(false);
  const [samBoxStartPoint, setSamBoxStartPoint] = useState<Point | null>(null);
  const [samBoxCurrentEndPoint, setSamBoxCurrentEndPoint] = useState<Point | null>(null);
  // Right-click context menu state
  const [contextMenu, setContextMenu] = useState<{ open: boolean; mouseX: number; mouseY: number; targetIds: string[] }>({ open: false, mouseX: 0, mouseY: 0, targetIds: [] });
  const [classMenuAnchorEl, setClassMenuAnchorEl] = useState<HTMLElement | null>(null);
  // We might not need drawnSamBox if onSamToolClick is called immediately onMouseUp
  // const [drawnSamBox, setDrawnSamBox] = useState<{ start: Point, end: Point } | null>(null);

  // Maintain aspect ratio when container changes
  const [prevContainerSize, setPrevContainerSize] = useState({
    width: 0,
    height: 0
  });

  // Ref to track drag end (passed to event hook - MUTABLE)
  const multiDragJustFinishedRef = useRef<boolean>(false) as MutableRefObject<boolean>; // Ensure it's mutable

  const lastAppliedRotation = useRef<number | null>(null);

  // Memoize the options object for useCanvasState
  const canvasStateOptions = useMemo(() => ({
    onDebugInfoUpdate: setDebugInfo
  }), [setDebugInfo]); // setDebugInfo is stable

  // --- Instantiate Hooks FIRST --- 
  // Custom hooks
  const canvasState = useCanvasState(canvasStateOptions);

  // --- Get container size using useResizeDetector ---
  const {
    width: containerWidth,
    height: containerHeight,
    ref: resizeRef
  } = useResizeDetector({
    handleHeight: true,
    handleWidth: true,
    refreshMode: 'throttle',
    refreshRate: 100 // Adjust refresh rate as needed
  });

  // --- Create a callback ref to set both refs --- 
  // This callback ref assigns the node to the internal state refs
  // and the ref needed by useResizeDetector.
  const setCombinedRef = useCallback((node: HTMLDivElement | null) => {
    // Assign to the ref required by useResizeDetector
    resizeRef(node);

    // Assign to the internal containerRef used by useCanvasState
    if (canvasState.containerRef) { 
      canvasState.containerRef.current = node;
    }
  }, [resizeRef, canvasState.containerRef]); // Dependencies: resizeRef func and internal containerRef

  // --- Pass container dimensions to canvasState ---
  useEffect(() => {
    if (containerWidth !== undefined && containerHeight !== undefined) {
      // Update svg dimensions directly as well (might be redundant if useCanvasState handles it)
      if (canvasState.svgRef.current) {
        canvasState.svgRef.current.setAttribute('width', `${containerWidth}`);
        canvasState.svgRef.current.setAttribute('height', `${containerHeight}`);
      }
    }
  }, [containerWidth, containerHeight, canvasState.svgRef]);
  
  // Get tool context for accessing current settings
  const { distanceEdgeSnapRadius, edgeStrengthThreshold } = useContext(ToolContext);
  // Context menu handlers
  const handleCanvasContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const selected = selectionContext.selectedMeasurementIds || [];
    const targetIds = (measurements || [])
      .filter(m => selected.includes(m.id) && (m.measurement_type === 'polygon' || m.measurement_type === 'edge_polygon' || m.measurement_type === 'rectangle'))
      .map(m => m.id);
    setContextMenu({ open: true, mouseX: e.clientX - 2, mouseY: e.clientY - 4, targetIds });
  }, [selectionContext.selectedMeasurementIds, measurements]);

  const handleCloseContextMenu = useCallback(() => setContextMenu(prev => ({ ...prev, open: false })), []);

  const openChangeClassSubmenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    setClassMenuAnchorEl(e.currentTarget as HTMLElement);
  }, []);
  const closeChangeClassSubmenu = useCallback(() => setClassMenuAnchorEl(null), []);

  const handleChangeLabelClass = useCallback(async (classId: string) => {
    try {
      if (!currentImage?.id || contextMenu.targetIds.length === 0) { handleCloseContextMenu(); return; }
      const cls = (labelClasses || []).find(c => c.id === classId);
      const color = cls?.color || '#FF0000';
      // Compute base counts per measurement_type for rename
      const selectedMs = (measurements || []).filter(m => contextMenu.targetIds.includes(m.id));
      const baseCounts = new Map<string, number>();
      for (const m of (measurements || [])) {
        if (m.image_id !== currentImage.id) continue;
        if (m.label_class_id !== classId) continue;
        const t = m.measurement_type;
        baseCounts.set(t, (baseCounts.get(t) || 0) + 1);
      }
      const perTypeIncrements = new Map<string, number>();
      // Build batch updates
      const updates = contextMenu.targetIds.map((id) => {
        const m = (measurements || []).find(meas => meas.id === id);
        const t = m?.measurement_type || 'polygon';
        const start = baseCounts.get(t) || 0;
        const usedSoFar = perTypeIncrements.get(t) || 0;
        const nextIndex = start + usedSoFar + 1;
        perTypeIncrements.set(t, usedSoFar + 1);
        return {
          measurementId: id,
          data: {
            image_id: m?.image_id,
            measurement_type: m?.measurement_type,
            points: m?.points,
            label_class_id: classId,
            color,
            label: cls ? `${cls.name}-${nextIndex}` : undefined,
          }
        };
      });
      // Try batch update first
      const res = await apiBatchUpdateMeasurements(currentImage.id, updates as any);
      if (!res.success) {
        // Fallback to per-item update
        for (const u of updates) {
          await dispatch(updateExistingMeasurement({ measurementId: u.measurementId, data: { ...(u.data as any), image_id: currentImage.id, measurement_type: 'polygon' } })).unwrap().catch(() => {});
        }
      } else {
        // Refresh current image measurements so color/label updates reflect immediately
        dispatch(fetchMeasurementsForImage(currentImage.id));
      }
    } finally {
      handleCloseContextMenu();
      closeChangeClassSubmenu();
    }
  }, [currentImage?.id, contextMenu.targetIds, labelClasses, measurements, dispatch, handleCloseContextMenu]);
  
  const imageLoader = useImageLoader();
  const measurementTools = useMeasurementTools({
    getCanvasCoordinates: canvasState.getCanvasCoordinates,
    getScreenCoordinates: canvasState.getScreenCoordinates,
    scale: canvasState.scale,
    measurements,
    currentImage,
    calibration,
    onCreateMeasurement: async data => {
      try {
        await dispatch(createNewMeasurement(data)).unwrap();
      } catch (err) {
        console.error("Error in createNewMeasurement:", err);
      }
    },
    onUpdateMeasurement: async (id, data) => {
      try {
        await dispatch(updateExistingMeasurement({
          measurementId: id,
          data
        })).unwrap();
      } catch (err) {
        console.error("Error in updateExistingMeasurement:", err);
      }
    },
    onUpdateLocalMeasurement: measurement => {
      dispatch(updateMeasurement(measurement));
    },
    isSnappingEnabled,
    snapRadius,
    dispatch,
    pathToolMode: pathToolMode,
    selectedMeasurementIds: selectionContext.selectedMeasurementIds, // Pass from selection context
    activeTool: activeTool,
    isShiftKeyPressedRef,
    isDistanceEdgeSnapEnabled
  });

  const handleLineDrawn = useCallback((start: Point, end: Point) => {
    console.log('Line drawn from', start, 'to', end);
    // Future: calculate angle and show dialog
  }, []);

  const {
      isDrawing: isDrawingAlignLine,
      startPoint: alignLineStart,
      endPoint: alignLineEnd,
      isAlignToolActive,
      isConfirmationOpen,
      horizontalAngle,
      verticalAngle,
      confirmRotation,
      cancelRotation,
  } = useAlignTool({
      canvas: canvasState.svgRef.current,
      scale: canvasState.scale,
      position: canvasState.position,
      applyRotation: applyRotation,
      currentRotationAngle: currentImage?.current_rotation_angle ?? 0,
  });

  // Calibration workflow hook
  const calibrationWorkflow = useCalibrationWorkflow({
    currentImageId: currentImage?.id ?? null,
    dispatch,
  });

  // Add keyboard event handlers for Shift key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setIsShiftKeyPressed(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setIsShiftKeyPressed(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // handleSelectMeasurement: Sets internal state, does NOT use context setter
  // This seems to be called only by MeasurementLayer now? Keep it for that purpose.
  const handleSelectMeasurement = useCallback((info: SelectedPointInfo) => {
    const enhancedInfo = {
      ...info,
      isFigureSelection: true
    };
    measurementTools.setSelectedPointInfo(enhancedInfo);
    // Don't start drag immediately for figure selections
    measurementTools.setIsDraggingPoint(info.isLineSegment || info.isPolygonInterior ? false : true);
    const measurementToEdit = measurements.find(m => m.id === info.measurementId);
    if (measurementToEdit) {
      measurementTools.setEditedMeasurement(measurementToEdit);
    } else {
      console.error("Could not find measurement to edit:", info.measurementId);
    }
  }, [measurementTools, measurements]); // Dependency on measurementTools setters

  const handleClearSelection = useCallback(() => {
    measurementTools.setSelectedPointInfo(null);
    measurementTools.setEditedMeasurement(null);
    measurementTools.setIsDraggingPoint(false);
    selectionContext.clearMeasurementSelection(); // Use context function
  }, [measurementTools, selectionContext.clearMeasurementSelection]);

  // --- Define Callbacks to pass into useCanvasEventHandlers ---
  // These callbacks remain here because they dispatch Redux actions or modify
  // complex state managed by useMeasurementTools based on the drag lifecycle.

  const onStartPointDrag = useCallback((pointInfo: SelectedPointInfo, startCoords: Point) => {
    if (activeTool === 'select') {
      const measurementToEdit = measurements.find(m => m.id === pointInfo.measurementId);
      if (!measurementToEdit) {
        console.error("[onStartPointDrag] Could not find measurement to edit:", pointInfo.measurementId);
        measurementTools.setActiveSelection({ type: 'none' });
        return;
      }
      console.log("[onStartPointDrag] Received pointInfo:", JSON.stringify(pointInfo)); // Log received pointInfo (stringified for full object)
      console.log("[onStartPointDrag] Checking condition parts: interactionType:", pointInfo.interactionType, "handleTypePresent:", !!pointInfo.handleType, "measurementType:", measurementToEdit?.measurement_type);

      // NEW: Handle resize handle interaction first
      if (pointInfo.interactionType === 'resizeHandle' && pointInfo.handleType && measurementToEdit.measurement_type === 'rectangle') {
        console.log("[onStartPointDrag] Initiating resize handle interaction for handle:", pointInfo.handleType);
        selectionContext.selectSingleMeasurement(pointInfo.measurementId); // Ensure the rectangle is selected
        canvasState.containerRef.current?.focus({ preventScroll: true });
        
        const resizeSelection: ResizeHandleSelection = {
          type: 'resizeHandle',
          measurementId: pointInfo.measurementId,
          handleType: pointInfo.handleType as RectangleHandleType,
          initialMeasurement: { ...measurementToEdit },
          dragStartCoords: startCoords,
        };
        measurementTools.setActiveSelection(resizeSelection);
        measurementTools.setIsDraggingPoint(true); // Use existing flag for now
        measurementTools.setEditedMeasurement({ ...measurementToEdit }); // Set for potential optimistic updates
        return; // End here for resize handle interaction
      }

      // Existing logic for point/figure selection and dragging
      if (isShiftKeyPressedRef.current) {
        selectionContext.toggleMeasurementSelection(pointInfo.measurementId);
      } else {
        if (!selectionContext.selectedMeasurementIds.includes(pointInfo.measurementId)) {
          selectionContext.selectSingleMeasurement(pointInfo.measurementId);
        }
      }
      canvasState.containerRef.current?.focus({ preventScroll: true });

      if (measurementToEdit) {
          // NEW: Prevent any interaction with 'interval_region' types
          if (measurementToEdit.measurement_type === 'interval_region') {
              console.log("[onStartPointDrag] Preventing interaction with interval_region measurement.");
              // Optionally clear selection if an interval_region is clicked and was part of a multi-selection
              // This ensures it cannot be part of a multi-drag action either.
              if (selectionContext.selectedMeasurementIds.includes(measurementToEdit.id)) {
                selectionContext.toggleMeasurementSelection(measurementToEdit.id); // Deselect it
              }
              return; 
          }

          const isEdgeOptimized = !!measurementToEdit.control_points && measurementToEdit.control_points.length > 0;
          if (isEdgeOptimized && pointInfo.pointIndex !== undefined && measurementToEdit.measurement_type !== 'distance') {
              console.log("[onStartPointDrag] Preventing point drag on optimized shape.");
              return;
          }

          let newSelection: Selection = { type: 'none' };
          if ((!isEdgeOptimized || measurementToEdit.measurement_type === 'distance') && pointInfo.pointIndex !== undefined) {
              const pointSelection: PointSelection = {
                  type: 'point', measurementId: pointInfo.measurementId, pointIndex: pointInfo.pointIndex,
                  offsetX: pointInfo.offsetX, offsetY: pointInfo.offsetY,
                  initialMeasurement: { ...measurementToEdit }, dragStartCoords: startCoords
              };
              newSelection = pointSelection;
          } else {
              const figureSelection: FigureSelection = {
                  type: 'figure', measurementId: pointInfo.measurementId,
                  offsetX: pointInfo.offsetX, offsetY: pointInfo.offsetY,
                  segmentIndex: isEdgeOptimized ? undefined : pointInfo.segmentIndex,
                  isPolygonInterior: pointInfo.isPolygonInterior,
                  initialMeasurement: { ...measurementToEdit }, dragStartCoords: startCoords
              };
              newSelection = figureSelection;
          }
          measurementTools.setActiveSelection(newSelection);
          measurementTools.setIsDraggingPoint(true);
      } else {
        console.error("[ImageCanvas:onStartPointDrag] Could not find measurement to edit:", pointInfo.measurementId);
        measurementTools.setActiveSelection({ type: 'none' });
      }
    } else {
      measurementTools.setActiveSelection({ type: 'none' });
    }
  }, [
      activeTool,
      isShiftKeyPressedRef,
      selectionContext.toggleMeasurementSelection,
      selectionContext.selectSingleMeasurement,
      selectionContext.selectedMeasurementIds,
      canvasState.containerRef,
      measurements,
      measurementTools
  ]);

  // Helper function to compare point arrays (still needed for drag end logic)
  const pointsAreEqual = useCallback((
    pointsA: Point[] | undefined | null,
    pointsB: Point[] | undefined | null
  ): boolean => {
    if (!pointsA && !pointsB) return true;
    if (!pointsA || !pointsB) return false;
    if (pointsA.length !== pointsB.length) return false;
    for (let i = 0; i < pointsA.length; i++) {
      if (pointsA[i].x !== pointsB[i].x || pointsA[i].y !== pointsB[i].y) {
        return false;
      }
    }
    return true;
  }, []); // No dependencies

  const onDragPoint = useCallback((currentCoords: Point, e: React.MouseEvent<HTMLDivElement>) => {
     const selection = measurementTools.activeSelection; 
     console.log("[onDragPoint] Active selection at start:", JSON.stringify(selection)); // Log active selection

     // NEW: Handle ResizeHandleSelection
     if (selection.type === 'resizeHandle') {
        console.log('[onDragPoint] ResizeHandleSelection detected. Handle:', selection.handleType, 'Coords:', currentCoords);
        const { initialMeasurement, handleType, dragStartCoords } = selection as ResizeHandleSelection;
        let fixedCorner: Point | null = null;

        // Determine fixed corner for corner drags
        if (handleType === 'topLeft') fixedCorner = initialMeasurement.points[2]; // bottomRight
        else if (handleType === 'topRight') fixedCorner = initialMeasurement.points[3]; // bottomLeft
        else if (handleType === 'bottomRight') fixedCorner = initialMeasurement.points[0]; // topLeft
        else if (handleType === 'bottomLeft') fixedCorner = initialMeasurement.points[1]; // topRight
        
        console.log('[onDragPoint] Initial Points:', JSON.stringify(initialMeasurement.points), 'Fixed Corner:', fixedCorner);

        const newPoints = resizeRectangle(
          initialMeasurement.points,
          handleType,
          currentCoords, // The current mouse position is the new position for the handle
          fixedCorner
        );
        console.log('[onDragPoint] New Points from resizeRectangle:', JSON.stringify(newPoints));

        measurementTools.setEditedMeasurement({
          ...initialMeasurement, // Spread initial measurement to keep other properties like id, type, color etc.
          points: newPoints, // Update only the points
        });
        return; // End here for resize handle drag
     }

     // Existing logic for point and figure drag
     if (selection.type === 'point' || selection.type === 'figure') {
        const { initialMeasurement, dragStartCoords, measurementId } = selection;
        const editedMeasurement = measurementTools.editedMeasurement;
        const isDraggingPoint = measurementTools.isDraggingPoint;

        if (isDraggingPoint && initialMeasurement && dragStartCoords && editedMeasurement && editedMeasurement.id === measurementId) {
           const pointIndexToUpdate = selection.type === 'point' ? selection.pointIndex : -1;

           let originalDraggedPointPos: Point;
           if (pointIndexToUpdate !== -1 && pointIndexToUpdate < initialMeasurement.points.length) {
               originalDraggedPointPos = initialMeasurement.points[pointIndexToUpdate];
           } else if (pointIndexToUpdate === -1 && selection.type === 'figure') { 
               originalDraggedPointPos = dragStartCoords; 
           } else {
               return; 
           }
           
           let targetPosFromMouse: Point;
           if (pointIndexToUpdate !== -1) { 
               const deltaX = currentCoords.x - dragStartCoords.x;
               const deltaY = currentCoords.y - dragStartCoords.y;
               targetPosFromMouse = { x: originalDraggedPointPos.x + deltaX, y: originalDraggedPointPos.y + deltaY };
           } else { // Figure drag
               targetPosFromMouse = currentCoords;
           }

           let potentialSnapPoint: Point | null = null;
           if (isSnappingEnabled) {
               potentialSnapPoint = measurementTools.findSnapPoint(e, snapRadius, true);
           }

           const finalTargetPosition = calculateInteractivePointPosition({
             orthoReferencePoint: originalDraggedPointPos,
             rawMousePoint: targetPosFromMouse, 
             initialSnapPoint: potentialSnapPoint as Point | null, 
             isOrthoLockActive: isShiftKeyPressedRef.current,
             performRefinedSnap: (pointToSnapFrom: Point) => {
               const dir = Math.abs(pointToSnapFrom.x - originalDraggedPointPos.x) > Math.abs(pointToSnapFrom.y - originalDraggedPointPos.y) ? 'horizontal' : 'vertical';
               const axisLock = { dir, value: dir === 'horizontal' ? originalDraggedPointPos.y : originalDraggedPointPos.x } as const;
               return measurementTools.findSnapPoint(
                   { clientX: 0, clientY: 0 },
                   snapRadius, 
                   true, 
                   pointToSnapFrom,
                   axisLock
               );
             }
           });
           
           let updatedPoints: Point[];
           let updatedControlPoints: Point[] | undefined = undefined;

           if (finalTargetPosition) {
               const isSnappedDistance = initialMeasurement.tool_mode === 'distance_edge_snap';

               if (pointIndexToUpdate !== -1) { // Point Drag
                   if (isSnappedDistance) {
                       const baseControlPoints = initialMeasurement.control_points ?? initialMeasurement.points;
                       updatedControlPoints = baseControlPoints.map((cp, index) => index === pointIndexToUpdate ? { ...finalTargetPosition } : cp);
                       // Also update the corresponding point in the `points` array for live preview
                       updatedPoints = initialMeasurement.points.map((p, index) => index === pointIndexToUpdate ? { ...finalTargetPosition } : p);
                   } else {
                       updatedPoints = initialMeasurement.points.map((p, index) => index === pointIndexToUpdate ? { ...finalTargetPosition } : p);
                       if (initialMeasurement.tool_mode === 'edge_path') {
                           const baseControlPoints = initialMeasurement.control_points ?? initialMeasurement.points;
                           updatedControlPoints = baseControlPoints.map((cp, index) => index === pointIndexToUpdate ? { ...finalTargetPosition } : cp);
                       }
                   }
               } else if (selection.type === 'figure') { // Figure Drag
                   const figureDragDeltaX = finalTargetPosition.x - dragStartCoords.x;
                   const figureDragDeltaY = finalTargetPosition.y - dragStartCoords.y;
                   updatedPoints = initialMeasurement.points.map(p => ({ x: p.x + figureDragDeltaX, y: p.y + figureDragDeltaY }));
                   if (initialMeasurement.control_points && initialMeasurement.control_points.length > 0) {
                       const baseControlPoints = initialMeasurement.control_points;
                       updatedControlPoints = baseControlPoints.map(cp => ({ x: cp.x + figureDragDeltaX, y: cp.y + figureDragDeltaY }));
                   }
               } else {
                    updatedPoints = initialMeasurement.points;
                    updatedControlPoints = initialMeasurement.control_points ?? undefined;
               }
           } else {
                updatedPoints = initialMeasurement.points;
                updatedControlPoints = initialMeasurement.control_points ?? undefined;
           }

           measurementTools.setEditedMeasurement({
               ...initialMeasurement,
               points: updatedPoints,
               control_points: updatedControlPoints,
           });
        }
     }
  }, [
      measurementTools, 
      isSnappingEnabled, 
      isShiftKeyPressedRef,
      snapRadius
  ]);

  const onEndPointDrag = useCallback(() => { // Reverted to non-async
      console.log('[ImageCanvas.onEndPointDrag] Entered onEndPointDrag callback.'); // Log entry into the callback
      const editedMeasurement = measurementTools.editedMeasurement;

      if (measurementTools.isDraggingPoint && editedMeasurement) {
          const selection = measurementTools.activeSelection;
          const initialMeasurement = (selection.type === 'point' || selection.type === 'figure' || selection.type === 'resizeHandle') ? selection.initialMeasurement : null;
          let pointsChanged = false;

          if (initialMeasurement && editedMeasurement) {
              pointsChanged = !pointsAreEqual(editedMeasurement.points, initialMeasurement.points) ||
                              !pointsAreEqual(editedMeasurement.control_points, initialMeasurement.control_points);
          }

          if (pointsChanged) {
                const { id, ...updateData } = editedMeasurement;
                const recalculated = recalculateMeasurementValue(
                    { points: updateData.points, measurement_type: updateData.measurement_type },
                    calibration
                );
                const finalMeasurementState: Measurement = {
                    ...editedMeasurement,
                    points: updateData.points,
                    control_points: updateData.control_points,
                    value: recalculated.value,
                    unit: recalculated.unit
                };

                // Optimistic update for UI responsiveness
                dispatch(updateMeasurement(finalMeasurementState));

                // Backend update for the dragged measurement
                const dataToSend: MeasurementUpdate = {
                    image_id: updateData.image_id,
                    measurement_type: updateData.measurement_type,
                    points: updateData.points,
                    control_points: updateData.control_points,
                    label: updateData.label,
                    color: updateData.color,
                    value: finalMeasurementState.value,
                    unit: finalMeasurementState.unit,
                    tool_mode: updateData.tool_mode
                };
                
                // Dispatch the first update. Chaining will happen based on this thunk's lifecycle.
                dispatch(updateExistingMeasurement({ measurementId: id, data: dataToSend }))
                    .unwrap() // unwrap to get payload or throw error, allows chaining .then
                    .then((updatedDraggedMeasurement: Measurement) => {
                        // STEP 1: Initial drag update successful, (updatedDraggedMeasurement is the result)
                        console.log(`[Drag End] Initial update for ${id} successful.`);

                        // STEP 2: Check if optimization is needed
                        if (updatedDraggedMeasurement && updatedDraggedMeasurement.measurement_type === 'distance' && updatedDraggedMeasurement.tool_mode === 'distance_edge_snap') {
                            console.log(`[Drag End] Snapped distance measurement ${updatedDraggedMeasurement.id} needs re-snapping.`);
                            
                            // Determine which points should be re-snapped based on drag type
                            let pointsToResnap: number[] = [];
                            if (selection.type === 'point' && typeof selection.pointIndex === 'number') {
                                // Point drag - only resnap the specific point that was dragged
                                pointsToResnap = [selection.pointIndex];
                                console.log(`[Drag End] Point drag detected - will resnap only point ${selection.pointIndex}`);
                            } else if (selection.type === 'figure') {
                                // Figure drag - resnap both points since both moved
                                pointsToResnap = [0, 1];
                                console.log(`[Drag End] Figure drag detected - will resnap both points [0, 1]`);
                            } else {
                                // Fallback - resnap all points (preserves current behavior)
                                pointsToResnap = [0, 1];
                                console.log(`[Drag End] Unknown drag type - will resnap all points [0, 1]`);
                            }
                            
                            console.log(`[Drag End] Using distanceEdgeSnapRadius: ${distanceEdgeSnapRadius}, edgeStrengthThreshold: ${edgeStrengthThreshold}`);
                            
                            // CRITICAL FIX: For distance measurements, send current points (not control_points) to prevent sync issues
                            // Distance measurements should use points as the source of truth, not control_points
                            const currentPoints = updatedDraggedMeasurement.points || updatedDraggedMeasurement.control_points;
                            console.log(`[Drag End] Sending current points for resnapping: ${JSON.stringify(currentPoints)}`);
                            
                            return dispatch(resnapDistanceMeasurement({
                                measurementId: updatedDraggedMeasurement.id,
                                controlPoints: currentPoints,  // Use current points, not control_points
                                pointsToResnap: pointsToResnap,
                                toolParameters: { 
                                    search_radius: distanceEdgeSnapRadius,
                                    edge_strength_threshold: edgeStrengthThreshold
                                }
                            })).unwrap();
                        } else if (updatedDraggedMeasurement && updatedDraggedMeasurement.control_points && updatedDraggedMeasurement.control_points.length > 0) {
                            console.log(`[Drag End] Edge path ${updatedDraggedMeasurement.id} needs optimization.`);
                            return dispatch(optimizeEdgePathMeasurement({
                                measurementId: updatedDraggedMeasurement.id,
                                controlPoints: updatedDraggedMeasurement.control_points
                            })).unwrap(); // Dispatch and chain promise
                        }
                        return Promise.resolve(updatedDraggedMeasurement); // Pass along if no optimization needed
                    })
                    .then((sourceMeasurementForIntervalRecalc: Measurement) => {
                        // STEP 3: Optimization (if any) is done, or we have the initially updated measurement.
                        // (sourceMeasurementForIntervalRecalc is the result of optimization, or updatedDraggedMeasurement)
                        if (!sourceMeasurementForIntervalRecalc) return; // Should not happen if previous steps succeeded

                        console.log(`[Drag End] Source for interval recalc (post-optimization if any): ${sourceMeasurementForIntervalRecalc.id}`);
                        const updatedSourceMeasurementId = sourceMeasurementForIntervalRecalc.id;
                        
                        measurements.forEach((m: Measurement) => {
                            if (m.measurement_type === 'interval_region' && m.figure_metadata) {
                                const metadata = m.figure_metadata as any; 
                                if (metadata.source_measurement_id1 === updatedSourceMeasurementId || 
                                    metadata.source_measurement_id2 === updatedSourceMeasurementId) {
                                    console.log(`[Drag End] Triggering recalculation for interval region: ${m.id} due to update of source: ${updatedSourceMeasurementId}`);
                                    dispatch(recalculateIntervalRegionMeasurement(m.id))
                                        .catch(recalcError => console.error(`[Drag End] Failed to recalculate interval region ${m.id}:`, recalcError));
                                }
                            }
                        });
                    })
                    .catch(error => {
                        console.error("[Drag End] Error in chained update/optimization/recalculation process:", error);
                    });
          } else {
              console.log(`[Drag End] Points did not change for measurement ${editedMeasurement.id}. Skipping update/optimization.`);
          }
          measurementTools.finishEditingMeasurement();
      } else {
           measurementTools.setIsDraggingPoint(false);
           measurementTools.setSelectedPointInfo(null);
           measurementTools.setEditedMeasurement(null);
           measurementTools.setActiveSelection({ type: 'none' });
      }

      // Multi-drag logic is now handled entirely within measurementTools.finishMultiDrag
      // The if (measurementTools.optimisticPositions) block has been removed.

  }, [
      measurementTools, 
      dispatch,
      calibration,
      measurements, 
      pointsAreEqual, 
      currentImage?.id,
      recalculateIntervalRegionMeasurement
      // Removed async/await specific dependencies like getState if they were there
  ]);

  // --- Callbacks wrapping measurementTools functions (for event hook) ---
  const onCompleteMeasurement = useCallback((points: Point[], toolType: string) => {
      // toolType isn't explicitly used by finalizeAndCreateMeasurement
      // as it uses activeTool from its own scope.
      measurementTools.finalizeAndCreateMeasurement(points);
  }, [measurementTools.finalizeAndCreateMeasurement]);

  const onAddPoint = useCallback((point: Point) => {
      measurementTools.setPoints((prevPoints) => [...prevPoints, point]);
  }, [measurementTools.setPoints]);

  const onStartDrawing = useCallback(() => {
      measurementTools.initiateDrawingState();
  }, [measurementTools.initiateDrawingState]);

  const onEndDrawing = useCallback(() => {
      measurementTools.resetDrawingState();
  }, [measurementTools.resetDrawingState]);

  const onUpdateTempPoint = useCallback((rawMousePoint: Point | null, potentialSnapPoint: Point | null) => {
      measurementTools.setTempPoint(rawMousePoint, potentialSnapPoint);
  }, [measurementTools.setTempPoint]);

  const onSetHoveredPoint = useCallback((info: SelectedPointInfo | null) => {
      measurementTools.setHoveredPointInfo(info);
  }, [measurementTools.setHoveredPointInfo]);


  const eventHandlers = useCanvasEventHandlers({
      activeTool: activeTool as ToolType,
      canvasState: canvasState, // Pass the entire canvasState object
      measurementTools: {
          activeSelection: measurementTools.activeSelection,
          setActiveSelection: measurementTools.setActiveSelection,
          isDrawingInteraction: measurementTools.isDrawingInteraction,
          points: measurementTools.points,
          findNearbyPoint: measurementTools.findNearbyPoint,
          updateMultiDragPositions: measurementTools.updateMultiDragPositions,
          finishMultiDrag: measurementTools.finishMultiDrag,
          optimisticPositions: measurementTools.optimisticPositions,
          setPoints: measurementTools.setPoints,
          setIsDrawingInteraction: measurementTools.setIsDrawingInteraction,
          resetDrawingState: measurementTools.resetDrawingState,
          setTempPoint: measurementTools.setTempPoint,
          finalizeAndCreateMeasurement: measurementTools.finalizeAndCreateMeasurement,
          findSnapPoint: measurementTools.findSnapPoint,
          setHoveredPointInfo: measurementTools.setHoveredPointInfo,
          setSelectedPointInfo: measurementTools.setSelectedPointInfo,
          setEditedMeasurement: measurementTools.setEditedMeasurement,
          isDraggingPoint: measurementTools.isDraggingPoint,
          getTempPoint: measurementTools.getTempPoint,
          isSelectingBox: measurementTools.isSelectingBox,
          updateBoxSelection: measurementTools.updateBoxSelection,
          finishEditingMeasurement: measurementTools.finishEditingMeasurement,
      },
      selectionContext: {
          selectedMeasurementIds: selectionContext.selectedMeasurementIds,
          selectSingleMeasurement: selectionContext.selectSingleMeasurement,
          toggleMeasurementSelection: selectionContext.toggleMeasurementSelection,
          clearMeasurementSelection: selectionContext.clearMeasurementSelection,
          setMultipleMeasurements: selectionContext.setMultipleMeasurements,
      },
      calibrationWorkflow: {
          completeCalibrationDrawing: calibrationWorkflow.completeCalibrationDrawing
      },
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
      onClearSelection: handleClearSelection,
      setCurrentMouseSvgPos,
      onSamToolClick,
      // Pass SAM box drawing states and setters
      isDrawingSamBox,
      setIsDrawingSamBox,
      samBoxStartPoint, // Though this is read in ImageCanvas, hook might modify/clear it
      setSamBoxStartPoint,
      samBoxCurrentEndPoint, // Same as above
      setSamBoxCurrentEndPoint,
      samPromptType, // Pass samPromptType from context
      // Props for new crop drawing functionality
      isCropToolActive: activeTool === 'crop',
      isDrawingNewCrop,
      setIsDrawingNewCrop,
      newCropStartRef,
      cropContext: { 
        setCropParams,
        naturalImageSize: imageLoader.canvasSize 
      }
  });

  // Track when image is ready to display
  const [isImageReady, setIsImageReady] = useState(false);

  // Effect: Mark image as ready after positioning is complete
  useEffect(() => {
    if (imageLoader.imageLoaded && imageLoader.drawableSource && imageLoader.canvasSize.width > 0 && !isImageReady) {
      // Use a slightly longer delay to ensure everything is rendered
      setTimeout(() => {
        setIsImageReady(true);
      }, 100);
    }
  }, [imageLoader.imageLoaded, imageLoader.drawableSource, imageLoader.canvasSize.width, canvasState.position, canvasState.scale, isImageReady]);

  // Effect: Create solid color background (not checkerboard)
  useEffect(() => {
    const container = canvasState.containerRef.current;
    if (container) {
      // Use a solid background color that matches the theme
      const backgroundColor = theme.palette.mode === 'light' ? '#F8F8F8' : '#1e1e1e';
      // Clear any existing background pattern
      container.style.backgroundImage = 'none';
      container.style.backgroundColor = backgroundColor;
    }
  }, [canvasState.containerRef, theme.palette.mode]);

  // Effect: When switching to a new image, reset the ready state
  useEffect(() => {
    setIsImageReady(false);
  }, [currentImage?.id]);

  // Memoize the image URL to prevent unnecessary changes
  const imageUrl = useMemo(() => {
    if (!currentImage?.id || !currentImage?.filename) return null;

    // Use a stable ID for cache busting
    const cacheId = currentImage.id;
    const API_BASE = 'http://localhost:8000';
    const directPath = `/uploads/${currentImage.filename}`;

    // If imageUpdateTimestamp exists, use that for version, otherwise use the image ID
    // This ensures cache busting only when needed
    const cacheKey = imageUpdateTimestamp ? `v=${imageUpdateTimestamp}` : `id=${cacheId}`;
    return `${API_BASE}${directPath}?${cacheKey}`;
  }, [currentImage?.id, currentImage?.filename,
  // Only update URL when timestamp changes, not on every render
  imageUpdateTimestamp]);

  // Effect: Load image when URL changes
  useEffect(() => {
    // Skip if no URL is available
    if (!imageUrl) {
      console.log('[ImageCanvas Load Effect] Skipping load: No imageUrl'); // Added log
      return;
    }
    console.log('[ImageCanvas Load Effect] Triggered. Loading image:', imageUrl, 'Timestamp:', imageUpdateTimestamp); // Added log
    // Use the loadImage function from our imageLoader hook
    imageLoader.loadImage(imageUrl, currentImage?.id, currentImage?.filename, imageUpdateTimestamp);
  }, [imageUrl]); // Only depend on the memoized imageUrl

  // --- NEW Effect: Fit image after load completes ---
  useEffect(() => {
    if (imageLoader.imageLoaded && imageLoader.drawableSource && imageLoader.canvasSize.width > 0 && imageLoader.canvasSize.height > 0) {
      console.log("[ImageCanvas Fit Effect] Image loaded, fitting to container.");
      // Ensure fit happens after the current render cycle completes
      requestAnimationFrame(() => {
          canvasState.fitImageToContainer();
      });
    }
  }, [
    imageLoader.imageLoaded, // Trigger when loading finishes
    imageLoader.drawableSource, // Ensure we have something to draw
    imageLoader.canvasSize.width, // Ensure dimensions are valid
    imageLoader.canvasSize.height,
    canvasState.fitImageToContainer // Stable function reference
  ]);
  // --- End NEW Effect ---

  // Effect: Reset image state when currentImage.id changes
  useEffect(() => {
    if (currentImage) {
      // Reset canvas state first
      canvasState.resetImageState();
      // Then reset the image loader
      imageLoader.resetImage();
      // Reset image ready state
      setIsImageReady(false);
    }
  }, [currentImage?.id, imageLoader, canvasState.resetImageState]);

  // Separate effect to update canvas size in state when image size changes
  useEffect(() => {
    if (imageLoader.canvasSize.width > 0 && imageLoader.canvasSize.height > 0) {
      canvasState.setCanvasSize({
        width: imageLoader.canvasSize.width,
        height: imageLoader.canvasSize.height
      });
    }
  }, [imageLoader.canvasSize.width, imageLoader.canvasSize.height, canvasState.setCanvasSize]);

  // Effect: Initial image setup after loading
  useEffect(() => {
    // Only run when image is fully loaded and size is available
    if (imageLoader.imageLoaded && imageLoader.drawableSource && imageLoader.canvasSize.width > 0) {
      // Allow the canvas drawing effect to complete first
      setTimeout(() => {
        // Automatically fit the image to the container
        canvasState.fitImageToContainer();
      }, 50);
    }
  }, [
  // Only run when these critical values change
  imageLoader.imageLoaded, !!imageLoader.drawableSource, canvasState.fitImageToContainer]);

  // Effect: Ensure image stays within bounds when container is resized
  useEffect(() => {
    const handleResize = () => {
      // Only process resize if we have a loaded image
      if (imageLoader.imageLoaded && imageLoader.drawableSource && imageLoader.canvasSize.width > 0) {
        // Get the minimum scale required to fill the viewport
        const minScale = canvasState.calculateMinScale();

        // If current scale is below minimum, adjust it
        if (canvasState.scale < minScale) {
          canvasState.setScale(minScale);
        }

        // Apply position constraints based on the current scale
        const constrainedPosition = canvasState.constrainPosition(canvasState.position, canvasState.scale);

        // Update position if it changed
        if (constrainedPosition.x !== canvasState.position.x || constrainedPosition.y !== canvasState.position.y) {
          canvasState.setPosition(constrainedPosition);
        }
      }
    };

    // Add resize listener
    window.addEventListener('resize', handleResize);

    // Initial run - but with a delay to avoid race conditions
    setTimeout(handleResize, 100);

    // Clean up
    return () => window.removeEventListener('resize', handleResize);
  }, [canvasState, imageLoader.imageLoaded, !!imageLoader.drawableSource]);

  // Set cursor based on active tool and state
  useEffect(() => {
    let newCursor = 'default';

    if (isSamProcessing) {
      newCursor = 'wait';
    } else if (activeTool === 'pan') {
      newCursor = canvasState.isDragging ? 'grabbing' : 'grab';
    } else if (activeTool === 'select') {
      if (measurementTools.hoveredPointInfo) {
        newCursor = measurementTools.isDraggingPoint ? 'grabbing' : 'grab';
      } else {
        newCursor = 'default';
      }
      if (measurementTools.activeSelection.type === 'multi-drag') {
        newCursor = 'grabbing';
      }
    } else if (activeTool === 'zoomIn') {
      newCursor = 'zoom-in';
    } else if (activeTool === 'zoomOut') {
      newCursor = 'zoom-out';
    } else if (activeTool === 'rotate') {
      newCursor = isAlignToolActive ? 'crosshair' : 'move';
    } else if (['crop', 'distance', 'angle', 'path', 'polygon', 'rectangle', 'count', 'samPolygon', 'calibrate'].includes(activeTool)) {
      newCursor = 'crosshair';
    } else if (activeTool === 'contrastbrightness') {
      newCursor = 'pointer';
    } else if (['threshold', 'detection', 'filter', 'contrastbrightness'].includes(activeTool)) {
      newCursor = 'not-allowed';
    }

    canvasState.setCursor(newCursor);
  }, [
    activeTool,
    isSamProcessing,
    canvasState.isDragging,
    measurementTools.isDraggingPoint,
    measurementTools.hoveredPointInfo,
    measurementTools.activeSelection.type,
    isAlignToolActive,
    canvasState.setCursor
  ]);

  // --- Update lastMouseSvgPos whenever currentMouseSvgPos changes ---
  // This is needed because the clipboard hook relies on lastMouseSvgPos,
  // and the event hook now updates currentMouseSvgPos.
  useEffect(() => {
      if (currentMouseSvgPos) {
          setLastMouseSvgPos(currentMouseSvgPos);
      }
  }, [currentMouseSvgPos]);

  // Add a non-passive wheel event listener (remains here)
  useEffect(() => {
    const container = canvasState.containerRef.current;
    if (!container) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Create a synthetic React event to pass to the handler from the hook
      const syntheticEvent = {
        deltaY: e.deltaY,
        clientX: e.clientX,
        clientY: e.clientY,
        preventDefault: () => e.preventDefault(),
        stopPropagation: () => e.stopPropagation()
      } as unknown as React.WheelEvent<HTMLDivElement>;
      eventHandlers.onWheel(syntheticEvent); // Call the handler from the hook
    };

    // Add event listener with {passive: false} to allow preventDefault()
    container.addEventListener('wheel', handleWheel, {
      passive: false
    });

    // Clean up
    return () => {
      if (container) { // Add null check for cleanup
         container.removeEventListener('wheel', handleWheel);
      }
    };
  }, [canvasState.containerRef, eventHandlers.onWheel]); // Depend on the handler from the hook

  // Effect: Handle container size changes (like when bottom panel expands)
  useEffect(() => {
    const container = canvasState.containerRef.current;
    // Only run if container and canvasSize are initialized, and image is loaded.
    if (container && canvasState.canvasSize.width > 0 && imageLoader.imageLoaded) { 
      const currentRect = container.getBoundingClientRect();
      
      // Check if actual dimensions have changed significantly to avoid rapid calls if not needed
      const didSizeChange = Math.abs(currentRect.width - prevContainerSize.width) > 1 || 
                            Math.abs(currentRect.height - prevContainerSize.height) > 1;

      if (prevContainerSize.width > 0 && prevContainerSize.height > 0 && didSizeChange) {
        console.log("[Size Change Effect] Container size changed, fitting image.");
        canvasState.fitImageToContainer();
      }

      if (didSizeChange) {
          console.log("[Size Change Effect] Updating prevContainerSize:", { width: currentRect.width, height: currentRect.height });
          setPrevContainerSize({ width: currentRect.width, height: currentRect.height });
      }
    }
    // Depend on containerWidth and containerHeight from useResizeDetector, and imageLoaded status
  }, [
    containerWidth, 
    containerHeight, 
    imageLoader.imageLoaded, // Ensure image is loaded before trying to fit
    canvasState.containerRef, // Ref itself might change initially
    canvasState.canvasSize.width, // Initial canvas size being set
    canvasState.fitImageToContainer, 
    // prevContainerSize is NOT in deps to avoid loop, it's read and set internally.
  ]);

  // Instantiate the Crop Mode Manager Hook
  useCropModeManager({
      activeTool,
      currentImageId: currentImage?.id,
      naturalImageSize: imageLoader.canvasSize, // Pass natural size from imageLoader
      canvasState: { // Pass necessary canvas state parts
          scale: canvasState.scale,
          position: canvasState.position,
          fitImageToContainer: canvasState.fitImageToContainer,
          setScale: canvasState.setScale,
          setPosition: canvasState.setPosition,
      },
      cropContext: { // Pass necessary crop context parts
          cropParams: cropParams,
          setCropParams: setCropParams,
          imageSizeForCrop: imageSizeForCrop,
          setImageSizeForCrop: setImageSizeForCrop,
          currentFitScale: currentFitScale,
          setCurrentFitScale: setCurrentFitScale,
      },
      savedViewRef, // Pass the ref
      previousToolRef, // Pass the ref
  });

  // Effect to reset crop if a newly drawn region is too small
  const previousIsDrawingNewCrop = useRef(isDrawingNewCrop);
  useEffect(() => {
    if (!isDrawingNewCrop && previousIsDrawingNewCrop.current && activeTool === 'crop') {
      if (cropParams && (cropParams.width < 5 || cropParams.height < 5)) {
        console.log("[ImageCanvas] New crop region is too small, resetting to default.");
        const naturalSize = imageLoader.canvasSize; 
        if (naturalSize.width > 0 && naturalSize.height > 0) {
          const defaultWidth = Math.max(1, Math.floor(naturalSize.width * 0.5));
          const defaultHeight = Math.max(1, Math.floor(naturalSize.height * 0.5));
          const defaultX = Math.max(0, Math.floor((naturalSize.width - defaultWidth) / 2));
          const defaultY = Math.max(0, Math.floor((naturalSize.height - defaultHeight) / 2));
          setCropParams({ x: defaultX, y: defaultY, width: defaultWidth, height: defaultHeight });
        }
      }
    }
    previousIsDrawingNewCrop.current = isDrawingNewCrop;
  }, [isDrawingNewCrop, cropParams, setCropParams, imageLoader.canvasSize, activeTool]);

  // Instantiate the Keyboard Shortcuts Hook
  const { handleKeyDown } = useCanvasKeyboardShortcuts({
      selectionContext: {
          selectedMeasurementIds: selectionContext.selectedMeasurementIds,
          clearMeasurementSelection: selectionContext.clearMeasurementSelection,
      },
      measurements,
      currentImageId: currentImage?.id,
      lastMouseSvgPos,
      containerRef: canvasState.containerRef, // Pass container ref for focus check
  });

  // --- Callbacks for Reporting State Changes --- 
  // Report container size changes
  useEffect(() => {
    if (onContainerSizeChange && containerWidth !== undefined && containerHeight !== undefined) {
      onContainerSizeChange({ width: containerWidth, height: containerHeight });
    }
  }, [onContainerSizeChange, containerWidth, containerHeight]);

  // Report canvas scale and position changes
  useEffect(() => {
    if (onCanvasStateChange) {
      onCanvasStateChange({ scale: canvasState.scale, position: canvasState.position });
    }
  }, [onCanvasStateChange, canvasState.scale, canvasState.position]);

  // Report image loaded state changes
  useEffect(() => {
    if (onImageLoadStateChange) {
      onImageLoadStateChange(imageLoader.imageLoaded);
    }
  }, [onImageLoadStateChange, imageLoader.imageLoaded]);
  // --- End Callbacks for Reporting State Changes --- 

  // --- Expose handle via useImperativeHandle --- 
  useImperativeHandle(ref, () => ({
    centerOnPoint: (targetPoint: Point) => {
      console.log('[ImageCanvas] centerOnPoint called with:', targetPoint);
      if (canvasState && containerWidth !== undefined && containerHeight !== undefined) {
        const { scale, setPosition } = canvasState;
        if (scale > 0) {
          // Calculate the top-left position needed to center the targetPoint
          const newX = (containerWidth / 2) - (targetPoint.x * scale);
          const newY = (containerHeight / 2) - (targetPoint.y * scale);
          
          console.log(`[ImageCanvas] Centering: newX=${newX.toFixed(2)}, newY=${newY.toFixed(2)}, scale=${scale}`);
          
          setPosition({ x: newX, y: newY });
        } else {
          console.warn('[ImageCanvas] centerOnPoint: Cannot center, scale is zero or invalid.');
        }
      } else {
        console.warn('[ImageCanvas] centerOnPoint: Cannot center, canvasState or container dimensions are missing.');
      }
    },
    fitImageToContainer: () => {
      if (canvasState) {
        console.log('[ImageCanvas] fitImageToContainer called via handle');
        canvasState.fitImageToContainer();
      }
    },
    setZoom100Percent: () => {
      if (canvasState) {
        console.log('[ImageCanvas] setZoom100Percent called via handle');
        canvasState.setZoom100Percent();
      }
    },
    setScale: (newScale: number) => {
      if (canvasState) {
        console.log(`[ImageCanvas] setScale called via handle with: ${newScale}`);
        // Add validation if needed (e.g., min/max scale) before calling setScale
        // For now, directly call the state setter
        canvasState.setScale(newScale);
      }
    }
  }), [canvasState, containerWidth, containerHeight]); // Dependencies include state/values needed by the handle

  // --- Render Logic --- 
  // Compute cursor based on active tool
  const computedCursor = useMemo(() => {
    if (isSamProcessing) return 'wait';
    if (['threshold', 'detection', 'filter', 'contrastbrightness'].includes(activeTool)) return 'not-allowed';
    if (activeTool === 'pan') {
      return canvasState.isDragging ? 'grabbing' : 'grab';
    }
    if (activeTool === 'select') {
      if (measurementTools.hoveredPointInfo) {
        return measurementTools.isDraggingPoint ? 'grabbing' : 'grab';
      }
      if (measurementTools.activeSelection.type === 'multi-drag') {
        return 'grabbing';
      }
    }
    if (activeTool === 'zoomIn') return 'zoom-in';
    if (activeTool === 'zoomOut') return 'zoom-out';
    if (['crop', 'distance', 'angle', 'path', 'polygon', 'rectangle', 'count', 'samPolygon', 'calibrate'].includes(activeTool)) {
      return 'crosshair';
    }
    if (activeTool === 'rotate') {
        return isAlignToolActive ? 'crosshair' : 'default';
    }
    return 'default';
  }, [
    activeTool,
    isSamProcessing,
    canvasState.isDragging,
    measurementTools.isDraggingPoint,
    measurementTools.hoveredPointInfo,
    measurementTools.activeSelection.type,
    isAlignToolActive
  ]);

  return <>
    <AlignToolDialog
        open={isConfirmationOpen}
        horizontalAngle={horizontalAngle}
        verticalAngle={verticalAngle}
        onConfirm={confirmRotation}
        onCancel={cancelRotation}
    />
    <Box
      ref={setCombinedRef}
      tabIndex={0}
      onContextMenu={handleCanvasContextMenu}
      onKeyDown={handleKeyDown}
      sx={{
        position: 'relative',
        overflow: 'hidden',
        width: '100%',
        height: '100%',
        cursor: computedCursor,
        userSelect: 'none',
        WebkitUserSelect: 'none',
        MozUserSelect: 'none',
        msUserSelect: 'none'
      }}
      onMouseDown={eventHandlers.onMouseDown}
      onMouseMove={eventHandlers.onMouseMove}
      onMouseUp={eventHandlers.onMouseUp}
      onMouseLeave={eventHandlers.onMouseLeave}
      onDoubleClick={eventHandlers.onDoubleClick}
     >

      {/* Image Rendering handled by the new component */}
      <ImageRenderer
        imageUrl={imageUrl} // Pass memoized URL
        drawableSource={imageLoader.drawableSource}
        imageLoaded={imageLoader.imageLoaded}
        error={imageLoader.error}
        isImageReady={isImageReady}
        position={canvasState.position}
        scale={canvasState.scale}
        canvasSize={canvasState.canvasSize} // Pass canvas size state
        imageCanvasRef={canvasState.imageCanvasRef}
        setCanvasSize={canvasState.setCanvasSize} // Pass setter
        fitImageToContainer={canvasState.fitImageToContainer} // Pass fit function
      />
      {/* Measurement Canvas */}
      <canvas ref={canvasState.measurementCanvasRef}
        width={containerWidth ?? 0}
        height={containerHeight ?? 0}
        className={styles.measurementCanvas} // Apply class
      />

    {/* SVG Overlay for Vector Graphics */}
    <svg ref={canvasState.svgRef}
      width={containerWidth ?? 0}
      height={containerHeight ?? 0}
      className={styles.svgOverlay} // Apply class
      style={{ pointerEvents: measurementTools.activeSelection.type === 'multi-drag' ? 'none' : 'auto', cursor: computedCursor }} // Set cursor here too
    >
        {/* Add CSS to disable pointer events on all SVG shape elements during multi-drag */}
        {measurementTools.activeSelection.type === 'multi-drag' && <defs>
            <style>{`
              line, circle, rect, path, polygon, polyline {
                pointer-events: none !important;
              }
            `}</style>
          </defs>}

        {/* Group element for applying transformations */}
        <g ref={canvasState.svgGroupRef}>

          {/* Measurement Rendering handled by the new component */}
          <MeasurementLayer
              // Data
              currentImage={currentImage}
              measurements={measurements}
              calibration={calibration}
              points={measurementTools.points}
              tempPoint={measurementTools.tempPoint}
              tempShapePoints={measurementTools.tempShapePoints} // Pass tempShapePoints
              // State
              activeTool={activeTool}
              isDrawingInteraction={measurementTools.isDrawingInteraction}
              isImageReady={isImageReady}
              selectedMeasurementIds={selectionContext.selectedMeasurementIds} // Use context value
              selectedPointInfo={measurementTools.selectedPointInfo}
              hoveredPoint={measurementTools.hoveredPointInfo}
              isDraggingPoint={measurementTools.isDraggingPoint}
              editedMeasurement={measurementTools.editedMeasurement}
              optimisticPositions={measurementTools.optimisticPositions}
              multiDragDelta={measurementTools.multiDragDelta} // This might need recalculating or passing differently if needed
              // Rendering Context
              scale={canvasState.scale}
              canvasPosition={canvasState.position}
              containerWidth={containerWidth ?? 0}
              containerHeight={containerHeight ?? 0}
              // Callbacks / Refs
              onSelectMeasurement={handleSelectMeasurement} // Keep existing callback for layer interaction
              multiDragJustFinishedRef={multiDragJustFinishedRef} // Pass ref
              areLabelsGloballyVisible={areLabelsGloballyVisible}
              // Selection state for label dragging
              activeSelection={measurementTools.activeSelection}
              setActiveSelection={measurementTools.setActiveSelection}
            />

          {/* Render alignment line */}
          {isDrawingAlignLine && alignLineStart && alignLineEnd && (
            <line
              x1={alignLineStart.x}
              y1={alignLineStart.y}
              x2={alignLineEnd.x}
              y2={alignLineEnd.y}
              stroke={theme.palette.primary.main}
              strokeWidth={2 / canvasState.scale}
              strokeDasharray={`${6 / canvasState.scale},${4 / canvasState.scale}`}
              pointerEvents="none"
            />
          )}

          {/* Snapping Radius Visualization */}
          <SnappingIndicator
              isSnappingEnabled={isSnappingEnabled}
              isDrawingInteraction={measurementTools.isDrawingInteraction}
              isDraggingPoint={measurementTools.isDraggingPoint}
              tempPoint={measurementTools.tempPoint}
              editedMeasurement={measurementTools.editedMeasurement}
              selectedPointInfo={measurementTools.selectedPointInfo}
              snapRadius={snapRadius}
              scale={canvasState.scale}
              activeSelection={measurementTools.activeSelection}
             />

          {/* Use the new SelectionBoxOverlay component */}
          <SelectionBoxOverlay
              selection={measurementTools.activeSelection.type === 'box' ? measurementTools.activeSelection as BoxSelection : null}
              scale={canvasState.scale}
          />

          {/* Render SAM Drawing Box */}
          {isDrawingSamBox && samBoxStartPoint && samBoxCurrentEndPoint && (
            <rect
              x={Math.min(samBoxStartPoint.x, samBoxCurrentEndPoint.x)}
              y={Math.min(samBoxStartPoint.y, samBoxCurrentEndPoint.y)}
              width={Math.abs(samBoxStartPoint.x - samBoxCurrentEndPoint.x)}
              height={Math.abs(samBoxStartPoint.y - samBoxCurrentEndPoint.y)}
              stroke={theme.palette.primary.main} // Use theme color
              strokeWidth={2 / canvasState.scale} // Adjust stroke width with scale
              fill="rgba(0, 128, 255, 0.2)" // Semi-transparent fill
              pointerEvents="none"
            />
          )}

          {/* Render CropOverlay when crop tool is active */}
          {activeTool === 'crop' && currentImage && <CropOverlay />}
        </g>
      </svg>

      {/* Debug Info Overlay */}
      <DebugInfoOverlay
          currentImage={currentImage}
          imageLoaded={imageLoader.imageLoaded}
          debugInfo={debugInfo}
          scale={canvasState.scale}
          // Add any other relevant state if needed for debugging
          activeSelectionType={measurementTools.activeSelection.type}
          isDrawing={measurementTools.isDrawingInteraction}
          isDraggingPoint={measurementTools.isDraggingPoint}
          isPanning={canvasState.isDragging}
      />

      {/* Conditionally render loading indicator for SAM processing */}
      {isSamProcessing && (
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.3)', // Semi-transparent overlay
            zIndex: 10, // Ensure it's above other canvas elements but below modals etc.
          }}
        >
          <CircularProgress color="inherit" sx={{ color: 'white'}} />
          {/* Optional: Add a text message here */}
          {/* <Typography sx={{ color: 'white', ml: 2 }}>Processing...</Typography> */}
        </Box>
      )}

      {/* Right-click Context Menu */}
      <Menu
        open={contextMenu.open}
        onClose={() => { handleCloseContextMenu(); closeChangeClassSubmenu(); }}
        anchorReference="anchorPosition"
        anchorPosition={contextMenu.open ? { top: contextMenu.mouseY, left: contextMenu.mouseX } : undefined}
        PaperProps={{ sx: { '& .MuiMenuItem-root': { fontSize: '0.8rem', minHeight: 26, lineHeight: 1.2 }, py: 0.5 } }}
      >
        {/* Context-based: render items only when polygons selected */}
        {contextMenu.targetIds.length > 0 && (
          <MenuItem onMouseEnter={openChangeClassSubmenu} onClick={openChangeClassSubmenu}>
            <ListItemText primary="Change Class Label" />
            <ListItemIcon sx={{ minWidth: 24 }}>
              <ChevronRightIcon fontSize="small" />
            </ListItemIcon>
          </MenuItem>
        )}
      </Menu>

      {/* Submenu for class selection */}
      <Menu
        open={Boolean(classMenuAnchorEl)}
        anchorEl={classMenuAnchorEl}
        onClose={closeChangeClassSubmenu}
        PaperProps={{ sx: { '& .MuiMenuItem-root': { fontSize: '0.8rem', minHeight: 26, lineHeight: 1.2 }, py: 0.25 } }}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      >
        {(labelClasses || []).map(cls => (
          <MenuItem key={cls.id} onClick={() => handleChangeLabelClass(cls.id)}>
            <ListItemIcon>
              <span style={{ width: 12, height: 12, background: cls.color, display: 'inline-block', border: '1px solid #999', borderRadius: 2 }} />
            </ListItemIcon>
            <ListItemText primary={cls.name} />
          </MenuItem>
        ))}
      </Menu>

    </Box>
  </>;
});

export default memo(ImageCanvas);
import {useRef, useEffect, useMemo } from 'react';
import { Point, ImageMetadata} from '@app-types/image';
import { Measurement, MeasurementCreate, MeasurementUpdate, Calibration} from '@app-types/measurement';
import { AppDispatch } from '@core/store';
import { useToolContext } from '@core/components/layout/Layout';
import { useAppSelector } from '@core/hooks/redux';
import { selectInteractionConfig } from '@core/store/slices/settingsSlice';
import { usePointInteraction } from '@core/hooks/usePointInteraction';
import { useMeasurementLifecycle } from '@core/hooks/useMeasurementLifecycle';
import { useSelectionAndEditing } from '@core/hooks/useSelectionAndEditing';

// Type definition for optimistic positions during multi-drag
export type MeasurementOptimisticPositions = Map<string, Point[]>;

interface UseMeasurementToolsOptions {
  getCanvasCoordinates: (e: React.MouseEvent<HTMLDivElement> | {
    clientX: number;
    clientY: number;
  }) => Point;
  getScreenCoordinates: (canvasPoint: Point) => Point;
  scale: number;
  measurements: Measurement[];
  currentImage: ImageMetadata | null;
  calibration: Calibration | null;
  onCreateMeasurement: (data: MeasurementCreate) => Promise<void>;
  onUpdateMeasurement: (id: string, data: MeasurementUpdate) => Promise<void>;
  onUpdateLocalMeasurement: (measurement: Measurement) => void;
  isSnappingEnabled: boolean;
  snapRadius: number;
  dispatch: AppDispatch;
  pathToolMode: 'path' | 'edge_path';
  selectedMeasurementIds: string[];
  activeTool: string;
  isShiftKeyPressedRef: React.RefObject<boolean>;
  isDistanceEdgeSnapEnabled: boolean;
}

export function useMeasurementTools({
  getCanvasCoordinates,
  getScreenCoordinates,
  scale,
  measurements,
  currentImage,
  calibration,
  onCreateMeasurement,
  onUpdateMeasurement,
  onUpdateLocalMeasurement,
  isSnappingEnabled,
  snapRadius,
  dispatch,
  pathToolMode,
  selectedMeasurementIds,
  activeTool,
  isShiftKeyPressedRef,
  isDistanceEdgeSnapEnabled
}: UseMeasurementToolsOptions) {
  // Get interaction config from Redux at the top level
  const interactionConfig = useAppSelector(selectInteractionConfig);

  // Instantiate the new selection and editing hook FIRST
  const selectionEditing = useSelectionAndEditing({
    measurements,
    currentImageId: currentImage?.id ?? null,
    calibration,
    dispatch,
  });

  // Instantiate the new point interaction hook SECOND
  const pointInteraction = usePointInteraction({
    measurements,
    scale,
    getScreenCoordinates,
    getCanvasCoordinates,
    interactionConfig,
    activeSelection: selectionEditing.activeSelection,
    editedMeasurement: selectionEditing.editedMeasurement,
    optimisticPositions: selectionEditing.optimisticPositions,
  });

  // Get context values needed for lifecycle hook
  const {
    polygonToolMode,
    distanceEdgeSnapRadius,
    edgeStrengthThreshold,
    // --- Get Graph Search Params from Context ---
    graphGaussianSigma,
    graphSnapRadiusPercent,
    graphEdgeMethod,
    graphCannyThreshold1,
    graphCannyThreshold2,
    graphEnableDenoise,
    graphDenoiseStrength,
    graphBaseCost,
    // --- Add NEW Optimization Params from Context ---
    graphSubdivisionThresholdPx,
    graphSnapFalloffFactor,
    graphPostSmoothingSigma,
    graphUseAstar,
    graphUsePyramid,
    graphPyramidCorridorWidthPx,
    // --- End NEW Optimization Params ---
    // Label Class for Rectangle Tool
    selectedLabelClassId,
    labelClasses
  } = useToolContext(); // Get modes and refinement params from context

  // Instantiate the new lifecycle hook THIRD
  const lifecycle = useMeasurementLifecycle({
    activeTool,
    pathToolMode,
    polygonToolMode: polygonToolMode as ('polygon' | 'edge_polygon'), // Assert type to match hook expectation
    isDistanceEdgeSnapEnabled,
    distanceEdgeSnapRadius,
    edgeStrengthThreshold,
    measurements,
    currentImageId: currentImage?.id ?? null,
    calibration,
    isShiftKeyPressedRef,
    dispatch,
    onCreateMeasurement,
    findSnapPoint: pointInteraction.findSnapPoint,
    snapRadius,
    selectedLabelClassId, // Pass the selected label class ID
    labelClasses, // Pass the available label classes
    graphParams: {
      graph_gaussian_sigma: graphGaussianSigma,
      graph_snap_radius_percent: graphSnapRadiusPercent,
      graph_edge_method: graphEdgeMethod,
      graph_canny_threshold1: graphCannyThreshold1,
      graph_canny_threshold2: graphCannyThreshold2,
      graph_enable_denoise: graphEnableDenoise,
      graph_denoise_strength: graphDenoiseStrength,
      graph_base_cost: graphBaseCost,
      graph_subdivision_threshold_px: graphSubdivisionThresholdPx,
      graph_snap_falloff_factor: graphSnapFalloffFactor,
      graph_post_smoothing_sigma: graphPostSmoothingSigma,
      graph_use_astar: graphUseAstar,
      graph_use_pyramid: graphUsePyramid,
      graph_pyramid_corridor_width_px: graphPyramidCorridorWidthPx
    }
  });

  // Store external dependencies in refs to prevent them from triggering callback re-creations
  const depsRef = useRef({
    currentImage,
    measurements,
    calibration,
    onCreateMeasurement,
    onUpdateMeasurement,
    onUpdateLocalMeasurement,
    isSnappingEnabled,
    snapRadius,
    getScreenCoordinates,
    getCanvasCoordinates,
    selectedMeasurementIds,
    activeTool,
    isShiftKeyPressedRef,
    dispatch
  });

  // Update refs when dependencies change
  useEffect(() => {
    depsRef.current = {
      currentImage,
      measurements,
      calibration,
      onCreateMeasurement,
      onUpdateMeasurement,
      onUpdateLocalMeasurement,
      isSnappingEnabled,
      snapRadius,
      getScreenCoordinates,
      getCanvasCoordinates,
      selectedMeasurementIds,
      activeTool,
      isShiftKeyPressedRef,
      dispatch
    };
  }, [currentImage, measurements, calibration, onCreateMeasurement, onUpdateMeasurement, onUpdateLocalMeasurement, isSnappingEnabled, snapRadius, getScreenCoordinates, getCanvasCoordinates, selectedMeasurementIds, activeTool, isShiftKeyPressedRef, dispatch]);

  // Update the ref in selectionEditing with the actual function from pointInteraction
  useEffect(() => {
    if (selectionEditing.setHoveredPointInfoRef) { // Check if ref exists
      selectionEditing.setHoveredPointInfoRef.current = pointInteraction.setHoveredPointInfo;
    }
  }, [pointInteraction.setHoveredPointInfo, selectionEditing.setHoveredPointInfoRef]);

  // Memoize the entire return value to prevent unnecessary re-renders
  return useMemo(() => {
    return {
      // --- State ---
      // State from Selection & Editing Hook
      selectedPointInfo: selectionEditing.selectedPointInfo,
      isDraggingPoint: selectionEditing.isDraggingPoint,
      editedMeasurement: selectionEditing.editedMeasurement,
      optimisticPositions: selectionEditing.optimisticPositions,
      multiDragDelta: selectionEditing.multiDragDelta,
      isSelectingBox: selectionEditing.isSelectingBox,
      selectionBoxStart: selectionEditing.selectionBoxStart,
      selectionBoxEnd: selectionEditing.selectionBoxEnd,
      activeSelection: selectionEditing.activeSelection,
      // State from Lifecycle Hook
      points: lifecycle.points,
      tempPoint: lifecycle._tempPoint,
      tempShapePoints: lifecycle.tempShapePoints,
      isDrawingInteraction: lifecycle.isDrawingInteraction,
      // State from Point Interaction Hook
      hoveredPointInfo: pointInteraction.hoveredPointInfo,

      // --- Setters / Actions ---
      // Setters/Actions from Selection & Editing Hook
      setSelectedPointInfo: selectionEditing.setSelectedPointInfo,
      setIsDraggingPoint: selectionEditing.setIsDraggingPoint,
      setEditedMeasurement: selectionEditing.setEditedMeasurement,
      setOptimisticPositions: selectionEditing.setOptimisticPositions,
      startBoxSelection: selectionEditing.startBoxSelection,
      updateBoxSelection: selectionEditing.updateBoxSelection,
      endBoxSelection: selectionEditing.endBoxSelection,
      setActiveSelection: selectionEditing.setActiveSelection,
      updateMultiDragPositions: selectionEditing.updateMultiDragPositions,
      finishMultiDrag: selectionEditing.finishMultiDrag,
      finishEditingMeasurement: selectionEditing.finishEditingMeasurement,
      resetSelectionAndEditingState: selectionEditing.resetSelectionAndEditingState,

      // Setters/Actions from Lifecycle Hook
      setPoints: lifecycle.setPoints,
      setTempPoint: (rawMousePoint: Point | null, potentialSnapPoint: Point | null) => {
        lifecycle.setTempPoint(rawMousePoint, potentialSnapPoint);
      },
      setIsDrawingInteraction: lifecycle.setIsDrawingInteraction,
      initiateDrawingState: lifecycle.initiateDrawingState,
      resetDrawingState: lifecycle.resetDrawingState,
      finalizeAndCreateMeasurement: lifecycle.finalizeAndCreateMeasurement,

      // Setters/Actions from Point Interaction Hook
      setHoveredPointInfo: pointInteraction.setHoveredPointInfo,
      findNearbyPoint: pointInteraction.findNearbyPoint,
      findSnapPoint: (
        eventOrCoords: React.MouseEvent<HTMLDivElement> | { clientX: number; clientY: number },
        customSnapRadius?: number,
        customIsSnappingEnabled?: boolean,
        overrideCanvasPoint?: Point,
        axisLock?: { dir: 'horizontal' | 'vertical'; value: number }
      ) => {
        return pointInteraction.findSnapPoint(
          eventOrCoords,
          customSnapRadius ?? depsRef.current.snapRadius,
          customIsSnappingEnabled ?? depsRef.current.isSnappingEnabled,
          overrideCanvasPoint,
          axisLock
        );
      },

      // --- Other Props/State ---
      isSnappingEnabled,
      getTempPoint: () => lifecycle._tempPoint
    };
  }, [
    // Dependencies - Include *all* state and functions returned above
    // Selection & Editing Hook State & Functions
    selectionEditing.selectedPointInfo, selectionEditing.isDraggingPoint, selectionEditing.editedMeasurement, selectionEditing.optimisticPositions, selectionEditing.multiDragDelta, selectionEditing.isSelectingBox, selectionEditing.selectionBoxStart, selectionEditing.selectionBoxEnd, selectionEditing.activeSelection,
    selectionEditing.setSelectedPointInfo, selectionEditing.setIsDraggingPoint, selectionEditing.setEditedMeasurement, selectionEditing.setOptimisticPositions,
    selectionEditing.startBoxSelection, selectionEditing.updateBoxSelection, selectionEditing.endBoxSelection, selectionEditing.setActiveSelection,
    selectionEditing.updateMultiDragPositions, selectionEditing.finishMultiDrag, selectionEditing.finishEditingMeasurement, selectionEditing.resetSelectionAndEditingState,
    // Lifecycle Hook State & Setters
    lifecycle.points, lifecycle._tempPoint, lifecycle.isDrawingInteraction,
    lifecycle.setPoints, lifecycle.setTempPoint, lifecycle.setIsDrawingInteraction, lifecycle.resetDrawingState, lifecycle.finalizeAndCreateMeasurement,
    lifecycle.initiateDrawingState,
    lifecycle.tempShapePoints,
    // Point Interaction Hook State & Setters
    pointInteraction.hoveredPointInfo,
    pointInteraction.setHoveredPointInfo, pointInteraction.findNearbyPoint, pointInteraction.findSnapPoint,
    // Other Props/State
    isSnappingEnabled,
    snapRadius,
    dispatch
  ]);
}
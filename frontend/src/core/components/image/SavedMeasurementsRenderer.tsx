import React, { useMemo, useRef } from 'react';
import simplify from 'simplify-js';
import { useAppSelector, useAppDispatch } from '@core/hooks/redux';
import { ImageMetadata, Point, DragDelta } from '@app-types/image';
import { Measurement, SelectedPointInfo, Calibration, RenderableMeasurementData, Selection, LabelSelection } from '@app-types/measurement';
import MeasurementRenderer from '@core/components/measurements/MeasurementRenderer';
import { getMeasurementBoundingBox, doRectanglesIntersect, BoundingBox } from '@core/utils/geometry';
import { updateExistingMeasurement } from '@core/store/slices/currentImageSlice';

// --- Helper for LOD --- 
const simplifyPoints = (points: Point[], epsilon: number, ensureClosed: boolean = false): Point[] => {
  if (!points || points.length <= 2) {
    return points; // Cannot simplify or not enough points
  }
  // Ensure points are in {x, y} format for simplify-js
  const pointsToSimplify = points.map(p => ({
    x: p.x,
    y: p.y
  }));
  // Apply RDP simplification
  const simplified = simplify(pointsToSimplify, epsilon, true);

  // Ensure closure for polygons if needed
  if (ensureClosed && simplified.length > 0 && (simplified[0].x !== simplified[simplified.length - 1].x || simplified[0].y !== simplified[simplified.length - 1].y)) {
    simplified.push(simplified[0]); // Add first point to the end
  }
  return simplified;
};
const getPointsToRender = (measurement: RenderableMeasurementData, epsilon: number, optimisticPositions: Map<string, Point[]> | null): Point[] => {
  // Check if optimistic positions exist for this measurement
  const basePoints = optimisticPositions?.get(measurement.id) ?? measurement.points;
  if (!basePoints) return []; // Handle case where points might be null/undefined

  // --- Restore Original simplification logic ---
  // Apply simplification if control_points exist (indicates edge path/polygon)
  // Check for control_points presence instead of tool_mode === 'edge_path'
  if (measurement.control_points && measurement.control_points.length > 0 && basePoints.length > 2) {
    const isPolygon = measurement.measurement_type === 'polygon';
    const simplified = simplifyPoints(basePoints, epsilon, isPolygon); // Ensure closure for polygons

    return simplified;
  }
  // --- End Original ---

  // Return base points for other types or if simplification is not applicable
  return basePoints;
};
// --- End Helper for LOD ---

interface SavedMeasurementsRendererProps {
  currentImage: ImageMetadata | null;
  measurements: Measurement[];
  scale: number;
  canvasPosition: Point;
  containerWidth: number;
  containerHeight: number;
  selectedPointInfo: SelectedPointInfo | null;
  hoveredPoint: SelectedPointInfo | null;
  isDraggingPoint: boolean;
  editedMeasurement: Measurement | null;
  activeTool: string;
  calibration: Calibration | null;
  onSelectMeasurement?: (info: SelectedPointInfo) => void;
  selectedMeasurementIds: string[];
  optimisticPositions: Map<string, Point[]> | null;
  multiDragDelta: DragDelta | null;
  multiDragJustFinishedRef: React.RefObject<boolean>;
  activeSelection: Selection;
  setActiveSelection: (selection: Selection) => void;
  areLabelsGloballyVisible?: boolean;
}
const SavedMeasurementsRenderer: React.FC<SavedMeasurementsRendererProps> = ({
  currentImage,
  measurements,
  scale,
  canvasPosition,
  containerWidth,
  containerHeight,
  selectedPointInfo,
  hoveredPoint,
  isDraggingPoint,
  editedMeasurement,
  activeTool,
  calibration,
  onSelectMeasurement,
  selectedMeasurementIds,
  optimisticPositions,
  multiDragDelta,
  multiDragJustFinishedRef,
  activeSelection,
  setActiveSelection,
  areLabelsGloballyVisible = true
}) => {
  const isFetchingMeasurements = useAppSelector(state => state.currentImage.isFetchingMeasurements);
  const dispatch = useAppDispatch();

  // Ref to track if a label drag operation is currently in progress
  const isLabelDragActiveRef = useRef(false);

  // Determine base tolerance - adjust this value based on visual results
  const BASE_TOLERANCE = 1.25; // Adjusted tolerance
  // Calculate epsilon based on scale for LOD. Lower scale (zoomed out) -> higher tolerance
  const epsilon = BASE_TOLERANCE / scale;

  // --- Viewport Culling Logic --- 
  const viewportSvgBBox: BoundingBox = useMemo(() => {
    // Convert viewport screen coordinates (top-left: 0,0; bottom-right: width, height)
    // to SVG canvas coordinates.
    const topLeftSvg = {
      x: (0 - canvasPosition.x) / scale,
      y: (0 - canvasPosition.y) / scale
    };
    const bottomRightSvg = {
      x: (containerWidth - canvasPosition.x) / scale,
      y: (containerHeight - canvasPosition.y) / scale
    };
    return {
      minX: topLeftSvg.x,
      minY: topLeftSvg.y,
      maxX: bottomRightSvg.x,
      maxY: bottomRightSvg.y
    };
  }, [canvasPosition, scale, containerWidth, containerHeight]);

  // Filter measurements to include only those intersecting the viewport
  const visibleMeasurements = useMemo(() => {
    const filtered = measurements.filter(m => {
      if (m.image_id !== currentImage?.id) return false; // Ensure it's for the current image
      const measurementBBox = getMeasurementBoundingBox(m);
      // Add a small buffer to the viewport to avoid culling items *just* off edge
      const buffer = 0; // Set buffer to 0 for more aggressive culling
      const bufferedViewport = {
        minX: viewportSvgBBox.minX - buffer,
        minY: viewportSvgBBox.minY - buffer,
        maxX: viewportSvgBBox.maxX + buffer,
        maxY: viewportSvgBBox.maxY + buffer
      };
      return doRectanglesIntersect(measurementBBox, bufferedViewport);
    });
    return filtered;
  }, [measurements, currentImage?.id, viewportSvgBBox]);
  // --- End Viewport Culling Logic --- 

  if (!currentImage?.id || isFetchingMeasurements) {
    return null;
  }
  const handleSelectFigure = (measurementId: string) => {
    if (onSelectMeasurement && activeTool === 'select') {
      const measurement = measurements.find(m => m.id === measurementId);
      if (measurement && measurement.measurement_type !== 'interval_region' && measurement.points && measurement.points.length > 0) {
        const selectionInfo = {
          measurementId,
          pointIndex: 0,
          offsetX: 0,
          offsetY: 0,
          isLineSegment: true,
          isFigureSelection: true,
          isWholeFigureClick: true,
          segmentIndex: 0
        };
        onSelectMeasurement(selectionInfo);
      }
    }
  };

  // Handler for starting a label drag
  const handleLabelDragStart = (measurementId: string, offsetX: number, offsetY: number) => {
    if (activeTool !== 'select') return;

    const measurement = measurements.find(m => m.id === measurementId);
    if (!measurement) {
      console.error("Could not find measurement for label drag:", measurementId);
      return;
    }
    
    isLabelDragActiveRef.current = true; // Mark label drag as active

    // Create a new label selection
    const labelSelection: LabelSelection = {
      type: 'label',
      measurementId,
      offsetX,
      offsetY,
      initialMeasurement: { ...measurement },
      dragStartCoords: { x: offsetX, y: offsetY }, // These are screen coords of mousedown
      initialLabelOffset: measurement.labelOffset
    };

    // Update active selection state (for other parts of UI, re-renders)
    setActiveSelection(labelSelection);
  };

  // Handler for during a label drag
  const handleLabelDrag = (measurementId: string, offsetX: number, offsetY: number) => {
    // This function is mainly for UI feedback - the component handles its own local state
    // If needed, we could update temporary/optimistic state here
  };

  // Handler for completing a label drag
  const handleLabelDragEnd = (measurementId: string, offsetX: number, offsetY: number) => {
    // Use the ref to check if this drag end corresponds to an active label drag
    if (!isLabelDragActiveRef.current) {
      if (activeSelection.type !== 'label'){
          // console.warn('[SMR] handleLabelDragEnd: Aborting because isLabelDragActiveRef is false and activeSelection is not label');
      } else {
          // console.warn('[SMR] handleLabelDragEnd: isLabelDragActiveRef is false, but activeSelection is label. Proceeding cautiously.');
      }
    }

    const measurement = measurements.find(m => m.id === measurementId);
    if (!measurement) {
      console.error("Could not find measurement for label drag end:", measurementId);
      isLabelDragActiveRef.current = false; // Reset ref even if erroring
      if (activeSelection.type === 'label' || isLabelDragActiveRef.current) setActiveSelection({ type: 'none' }); // Reset selection if it was label related
      return;
    }

    if (isLabelDragActiveRef.current) { // Only dispatch if this drag cycle was for a label
        const updatedMeasurementData: Partial<Measurement> = {
          image_id: measurement.image_id, 
          labelOffset: { x: offsetX, y: offsetY },
          isLabelCustomPositioned: true
        };

        dispatch(updateExistingMeasurement({
          measurementId,
          data: updatedMeasurementData
        }));
    } else {
        // console.warn('[SMR] handleLabelDragEnd: Skipped dispatch because isLabelDragActiveRef was false. Measurement ID:', measurementId);
    }

    isLabelDragActiveRef.current = false;
    if (activeSelection.type === 'label') { 
        setActiveSelection({ type: 'none' });
    }
  };

  return <>
      {/* --- Render Visible Saved Measurements --- */} 
      {visibleMeasurements.map(m => {
      const isSelected = selectedMeasurementIds.includes(m.id);
      const isSingleEdited = editedMeasurement?.id === m.id;

      // Get points to render, considering optimistic updates and LOD
      const pointsForRender = getPointsToRender(m, epsilon, optimisticPositions);

      // Determine the measurement data to pass down, prioritizing edited state
      let measurementToPass: RenderableMeasurementData;
      if (isSingleEdited) {
        measurementToPass = {
          ...editedMeasurement,
          points: editedMeasurement.points
        };
      } else {
        measurementToPass = {
          ...m,
          points: pointsForRender
        };
      }

      // Determine if this measurement is being multi-dragged
      const isBeingMultiDragged = multiDragDelta !== null && selectedMeasurementIds.includes(m.id);

      // +++ DETAILED LOGGING for specific measurement +++
      if (m.id === "YOUR_MEASUREMENT_ID_TO_WATCH") {}
      // +++ END LOGGING +++

      return <MeasurementRenderer 
        key={m.id} 
        measurement={measurementToPass} 
        scale={scale} 
        isSelected={isSelected} 
        selectedPointInfo={selectedPointInfo} 
        hoveredPoint={hoveredPoint} 
        isDraggingPoint={isDraggingPoint} 
        activeTool={activeTool} 
        calibration={calibration} 
        onSelectFigure={handleSelectFigure} 
        isBeingMultiDragged={isBeingMultiDragged} 
        optimisticPositions={optimisticPositions} 
        multiDragJustFinishedRef={multiDragJustFinishedRef}
        onLabelDragStart={handleLabelDragStart}
        onLabelDrag={handleLabelDrag}
        onLabelDragEnd={handleLabelDragEnd}
        isLabelBeingDragged={activeSelection.type === 'label' && activeSelection.measurementId === m.id}
        areLabelsGloballyVisible={areLabelsGloballyVisible}
      />;
    })}
    </>;
};
export default SavedMeasurementsRenderer;
import { useState, useCallback, useRef, useEffect } from 'react';
import { Point, ImageMetadata } from '@app-types/image';
import { Measurement, MeasurementCreate, MeasurementType, Calibration } from '@app-types/measurement';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { selectIsMeasurementActive, markDrawingSessionActive } from '@core/store/slices/currentImageSlice';
import { recalculateMeasurementValue, PointBasedMeasurementInput } from '@core/utils/measurementUtils';
import { AppDispatch } from '@core/store';
import { calculateInteractivePointPosition } from '@core/utils/geometry';

// Moved from useMeasurementTools
const TOOL_TYPE_ALIASES: { [key: string]: string } = {
  distance: 'dist',
  angle: 'ang',
  area: 'area',
  path: 'path',
  polygon: 'poly',
  calibrate: 'calib'
};
const DEFAULT_MEASUREMENT_COLOR = '#FF0000'; // Red
const ACTIVE_MEASUREMENT_COLOR = '#FFA500'; // Orange

interface UseMeasurementLifecycleArgs {
  // Config / Context
  activeTool: string;
  pathToolMode: 'path' | 'edge_path';
  polygonToolMode: 'polygon' | 'edge_polygon'; // Assuming this context exists
  isDistanceEdgeSnapEnabled: boolean;
  distanceEdgeSnapRadius: number;
  edgeStrengthThreshold: number;
  measurements: Measurement[]; // Needed for provisional label generation
  currentImageId: string | null;
  calibration: Calibration | null;
  isShiftKeyPressedRef: React.RefObject<boolean>;
  // Callbacks / Dispatch
  dispatch: AppDispatch; // Keep dispatch for now if needed by createNewMeasurement or others
  onCreateMeasurement: (data: MeasurementCreate) => Promise<void>;
  // Function for snapping
  findSnapPoint: (
    // Match the signature of findSnapPoint from usePointInteraction more closely for the refined snap
    // It might take a mouse-like event or an override point.
    // For the refined snap, we primarily care about calling it with an override point.
    eventOrCoords: React.MouseEvent<HTMLDivElement> | { clientX: number; clientY: number }, 
    snapRadius: number, 
    isSnappingEnabled: boolean, 
    overrideCanvasPoint?: Point,
    axisLock?: { dir: 'horizontal' | 'vertical'; value: number }
  ) => Point | null;
  snapRadius: number; // Needed for the findSnapPoint call
  // Label Class for Rectangle Tool
  selectedLabelClassId: string;
  labelClasses?: { id: string; name: string; color: string }[]; // Available label classes for color lookup
  // Graph Params (if needed for edge_path creation)
  graphParams?: {
      graph_gaussian_sigma?: number;
      graph_snap_radius_percent?: number;
      graph_edge_method?: "sobel" | "canny" | "laplacian" | undefined;
      graph_canny_threshold1?: number;
      graph_canny_threshold2?: number;
      graph_enable_denoise?: boolean;
      graph_denoise_strength?: number;
      graph_base_cost?: number;
      graph_subdivision_threshold_px?: number;
      graph_snap_falloff_factor?: number;
      graph_post_smoothing_sigma?: number;
      graph_use_astar?: boolean;
      graph_use_pyramid?: boolean;
      graph_pyramid_corridor_width_px?: number;
  };
}

export function useMeasurementLifecycle({
  activeTool,
  pathToolMode,
  polygonToolMode,
  isDistanceEdgeSnapEnabled,
  distanceEdgeSnapRadius,
  edgeStrengthThreshold,
  measurements,
  currentImageId,
  calibration,
  isShiftKeyPressedRef,
  dispatch,
  onCreateMeasurement,
  findSnapPoint,
  snapRadius,
  selectedLabelClassId,
  labelClasses,
  graphParams,
}: UseMeasurementLifecycleArgs) {

  const [points, setPoints] = useState<Point[]>([]);
  const [_tempPoint, _setTempPoint] = useState<Point | null>(null);
  const [isDrawingInteraction, setIsDrawingInteraction] = useState<boolean>(false);
  const [tempShapePoints, _setTempShapePoints] = useState<Point[] | null>(null); // Added for rectangle preview

  // Listen to Redux store for external measurement cancellations (e.g., Escape key)
  const isMeasurementActiveInStore = useAppSelector(selectIsMeasurementActive);

  const setTempPoint = useCallback((rawMousePoint: Point | null, initialSnapPointForTemp: Point | null) => {
    if (!rawMousePoint) {
      _setTempPoint(null);
      _setTempShapePoints(null); // Clear shape preview
      return;
    }

    const shiftPressed = isShiftKeyPressedRef.current ?? false;
    let finalTempPoint: Point;

    // Logic for rectangle preview
    if (activeTool === 'rectangle' && points.length === 1 && isDrawingInteraction) {
      const p1 = points[0];
      const p2 = rawMousePoint; // Use raw mouse point for the second corner of the preview
      const previewRectPoints: Point[] = [
        p1,
        { x: p2.x, y: p1.y },
        p2,
        { x: p1.x, y: p2.y }
      ];
      _setTempShapePoints(previewRectPoints);
    } else {
      _setTempShapePoints(null); // Clear shape preview for other tools or states
    }

    // Determine ortho reference point for preview based on active tool and current points
    let orthoReferenceForPreview: Point | undefined = undefined;
    if (points.length > 0) {
        // For all tools that draw sequential points, the ortho lock for the temp point
        // should be relative to the last successfully placed point.
        // This includes: distance, calibrate, angle (for both first and second leg),
        // path, edge_path, polygon, area.
        const toolsWithSequentialPoints = [
            'distance', 'calibrate', 'angle', 
            'path', 'edge_path', 
            'polygon', 'area'
        ];
        if (toolsWithSequentialPoints.includes(activeTool)) {
            orthoReferenceForPreview = points[points.length - 1];
        }
    }

    if (shiftPressed && orthoReferenceForPreview) {
      // Ortho lock is ON; use default cardinal axes only
      finalTempPoint = calculateInteractivePointPosition({
        orthoReferencePoint: orthoReferenceForPreview,
        rawMousePoint: rawMousePoint,             // Current mouse position
        initialSnapPoint: initialSnapPointForTemp, // Initial snap based on mouse (passed in)
        isOrthoLockActive: true,                  // Ortho lock is active
        performRefinedSnap: (pointToSnapFrom: Point) => {
          if (!orthoReferenceForPreview) return null;
          // Determine active axis direction from reference and current locked axis point
          const dir = Math.abs(pointToSnapFrom.x - orthoReferenceForPreview.x) > Math.abs(pointToSnapFrom.y - orthoReferenceForPreview.y) ? 'horizontal' : 'vertical';
          const axisLock = { dir, value: dir === 'horizontal' ? orthoReferenceForPreview.y : orthoReferenceForPreview.x } as const;

          return findSnapPoint(
            { clientX: 0, clientY: 0 },
            snapRadius,
            true,
            pointToSnapFrom,
            axisLock
          );
        }
      });
    } else {
      // Ortho lock is OFF, or no valid ortho reference for the current drawing state
      // Standard behavior: use initial snap point if available, else raw mouse point
      finalTempPoint = initialSnapPointForTemp || rawMousePoint;
    }
    _setTempPoint(finalTempPoint);
  }, [activeTool, points, isShiftKeyPressedRef, _setTempPoint, findSnapPoint, snapRadius, isDrawingInteraction, _setTempShapePoints]);

  const getProvisionalLabel = useCallback((toolType: string) => {
    // For rectangle tool with a selected label class, use the class name
    if (toolType === 'rectangle' && selectedLabelClassId && labelClasses) {
      const selectedClass = labelClasses.find(cls => cls.id === selectedLabelClassId);
      if (selectedClass) {
        const count = measurements.filter(m => 
          m.measurement_type === toolType && 
          m.label_class_id === selectedLabelClassId
        ).length + 1;
        return `${selectedClass.name}-${count}`;
      }
    }
    // For polygon tool with a selected label class, use the class name as prefix too
    if (toolType === 'polygon' && selectedLabelClassId && labelClasses) {
      const selectedClass = labelClasses.find(cls => cls.id === selectedLabelClassId);
      if (selectedClass) {
        const count = measurements.filter(m => 
          m.measurement_type === toolType && 
          m.label_class_id === selectedLabelClassId
        ).length + 1;
        return `${selectedClass.name}-${count}`;
      }
    }
    
    // Default label generation for other tools or when no class is selected
    const alias = TOOL_TYPE_ALIASES[toolType] || toolType.substring(0, 4);
    const count = measurements.filter(m => m.measurement_type === toolType).length + 1;
    return `${alias}-${count}`;
  }, [measurements, selectedLabelClassId, labelClasses]);

  const resetDrawingState = useCallback(() => {
    setPoints([]);
    // Call the direct state setter for _tempPoint and clear tempShapePoints
    _setTempPoint(null); 
    _setTempShapePoints(null); // Ensure tempShapePoints is also cleared
    setIsDrawingInteraction(false);
  }, [_setTempPoint, _setTempShapePoints, setIsDrawingInteraction, setPoints]);

  const initiateDrawingState = useCallback(() => {
    setIsDrawingInteraction(true);
    dispatch(markDrawingSessionActive());
  }, [dispatch, setIsDrawingInteraction]);

  useEffect(() => {
    if (!isMeasurementActiveInStore && isDrawingInteraction) {
      // If the store says no measurement is active, but the hook's local state
      // (isDrawingInteraction) thinks one is, then reset the hook's drawing state.
      // This handles external cancellations like pressing Escape.
      resetDrawingState();
    }
  }, [isMeasurementActiveInStore, resetDrawingState, isDrawingInteraction]);

  const finalizeAndCreateMeasurement = useCallback((finalPoints: Point[], calculatedValue?: number, calculatedUnit?: string) => {
    if (!currentImageId) {
        console.error("[finalizeAndCreateMeasurement] Missing currentImageId");
        resetDrawingState();
        return;
    }
    if (finalPoints.length === 0) {
        console.warn("[finalizeAndCreateMeasurement] No points to finalize.");
        resetDrawingState();
        return;
    }

    let finalMeasurementTypeString: MeasurementType;
    let toolModeToUse: string | undefined = undefined;
    let color: string;

    if (activeTool === 'path' || activeTool === 'edge_path') {
      toolModeToUse = pathToolMode;
      finalMeasurementTypeString = pathToolMode === 'edge_path' ? 'edge_path' : 'path';
      color = pathToolMode === 'edge_path' ? DEFAULT_MEASUREMENT_COLOR : ACTIVE_MEASUREMENT_COLOR;
    } else if (activeTool === 'polygon') {
      toolModeToUse = polygonToolMode; 
      finalMeasurementTypeString = 'polygon';
      // Use class color for polygons if a default class is selected
      if (selectedLabelClassId && labelClasses) {
        const selectedClass = labelClasses.find(cls => cls.id === selectedLabelClassId);
        color = selectedClass ? selectedClass.color : DEFAULT_MEASUREMENT_COLOR;
      } else {
        color = DEFAULT_MEASUREMENT_COLOR;
      }
    } else if (activeTool === 'distance') {
      finalMeasurementTypeString = 'distance';
      toolModeToUse = isDistanceEdgeSnapEnabled ? 'distance_edge_snap' : undefined;
      color = DEFAULT_MEASUREMENT_COLOR;
    } else {
      finalMeasurementTypeString = activeTool as MeasurementType;
      toolModeToUse = undefined;
      
      // For rectangle tool with a selected label class, use the class color
      if (finalMeasurementTypeString === 'rectangle' && selectedLabelClassId && labelClasses) {
        const selectedClass = labelClasses.find(cls => cls.id === selectedLabelClassId);
        color = selectedClass ? selectedClass.color : DEFAULT_MEASUREMENT_COLOR;
      } else {
        color = DEFAULT_MEASUREMENT_COLOR;
      }
    }

    const calculationInput: PointBasedMeasurementInput = {
      points: finalPoints,
      measurement_type: finalMeasurementTypeString,
    };
    const valueResult = recalculateMeasurementValue(calculationInput, calibration);
    const finalValue = calculatedValue ?? valueResult.value;
    const finalUnit = calculatedUnit ?? valueResult.unit;

    let finalMeasurementData: Partial<MeasurementCreate & { tool_mode?: string }> = {
      image_id: currentImageId,
      points: finalPoints,
      label: getProvisionalLabel(finalMeasurementTypeString),
      color: color,
      measurement_type: finalMeasurementTypeString,
      tool_mode: toolModeToUse,
    };

    if ((toolModeToUse === 'edge_path' || toolModeToUse === 'distance_edge_snap') && graphParams) {
         finalMeasurementData = { ...finalMeasurementData, ...graphParams };
    } else if (toolModeToUse === 'edge_polygon' && graphParams) {
        // TODO: Add logic if edge_polygon needs specific graph params separate from edge_path
        finalMeasurementData = { ...finalMeasurementData, ...graphParams };
    }

    // Add tool_parameters for distance_edge_snap
    if (toolModeToUse === 'distance_edge_snap') {
      finalMeasurementData.tool_parameters = {
        search_radius: distanceEdgeSnapRadius,
        edge_strength_threshold: edgeStrengthThreshold
      };
      console.log(`[Distance Edge Snap] Using search_radius: ${distanceEdgeSnapRadius}, edge_strength_threshold: ${edgeStrengthThreshold}`);
    }

    // Add label_class_id for rectangle/polygon if a class is selected
    if ((finalMeasurementTypeString === 'rectangle' || finalMeasurementTypeString === 'polygon') && selectedLabelClassId) {
      finalMeasurementData.label_class_id = selectedLabelClassId;
    }

    const completeMeasurementData: MeasurementCreate = {
      ...(finalMeasurementData as Omit<MeasurementCreate, 'value' | 'unit'>),
      value: finalValue,
      unit: finalUnit,
    };

    onCreateMeasurement(completeMeasurementData);
    resetDrawingState();

  }, [
    currentImageId, 
    activeTool, 
    pathToolMode, 
    polygonToolMode, 
    isDistanceEdgeSnapEnabled,
    distanceEdgeSnapRadius,
    edgeStrengthThreshold,
    calibration, 
    onCreateMeasurement, 
    resetDrawingState, 
    getProvisionalLabel,
    selectedLabelClassId,
    labelClasses,
    graphParams
  ]);

  return {
    // Drawing State
    points,
    _tempPoint,
    tempShapePoints, // Expose tempShapePoints
    isDrawingInteraction,
    // Setters / Actions
    setPoints,
    setTempPoint,
    setIsDrawingInteraction,
    initiateDrawingState, // Expose new function
    finalizeAndCreateMeasurement,
    resetDrawingState,
  };
} 
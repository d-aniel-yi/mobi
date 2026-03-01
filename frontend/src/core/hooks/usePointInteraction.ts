import { useState, useCallback, useRef } from 'react';
import { Point } from '@app-types/image';
import { Measurement, SelectedPointInfo, Selection, RectangleHandleType } from '@app-types/measurement';
import { calculateDistance, UnitVector, intersectAxisWithSegment } from '@core/utils/geometry';
import { InteractionConfig } from '@core/config/interaction'; // Import the type directly
import { MeasurementOptimisticPositions } from '@core/hooks/useMeasurementTools';
import { useSpatialIndex } from '@core/context/MeasurementSpatialIndexContext';

interface UsePointInteractionArgs {
  measurements: Measurement[];
  scale: number;
  getScreenCoordinates: (canvasPoint: Point) => Point;
  getCanvasCoordinates: (e: React.MouseEvent<HTMLDivElement> | { clientX: number; clientY: number }) => Point;
  interactionConfig: InteractionConfig; // Use the imported type
  activeSelection: Selection;
  editedMeasurement: Measurement | null;
  optimisticPositions: MeasurementOptimisticPositions | null;
}

// SnapPoint extends Point with optional segmentAngle indicating the unit vector
// direction of the segment that the snap point lies on (if applicable).
export interface SnapPoint extends Point { segmentAngle?: UnitVector }

export function usePointInteraction({
  measurements,
  scale,
  getScreenCoordinates,
  getCanvasCoordinates,
  interactionConfig,
  activeSelection,
  editedMeasurement,
  optimisticPositions,
}: UsePointInteractionArgs) {

  const [hoveredPointInfo, setHoveredPointInfo] = useState<SelectedPointInfo | null>(null);

  // Helper: Distance from point to line segment (squared, in canvas coords)
  const distanceToLineSegmentSqCanvas = useCallback((p: Point, a: Point, b: Point): {
    distanceCanvasSq: number;
    closestPointCanvas: Point;
  } => {
    const l2 = calculateDistance(a, b) ** 2;
    if (l2 === 0) return { distanceCanvasSq: calculateDistance(p, a) ** 2, closestPointCanvas: a };
    const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
    const clampedT = Math.max(0, Math.min(1, t));
    const closestPointCanvas = { x: a.x + clampedT * (b.x - a.x), y: a.y + clampedT * (b.y - a.y) };
    const distanceCanvasSq = calculateDistance(p, closestPointCanvas) ** 2;
    return { distanceCanvasSq, closestPointCanvas };
  }, []); // Depends only on calculateDistance

  // Find nearby point/feature for selection/hovering
  const findNearbyPoint = useCallback((e: React.MouseEvent<HTMLDivElement>): SelectedPointInfo | null => {
    const POINT_HIT_RADIUS = interactionConfig.POINT_HIT_RADIUS;
    const LINE_HIT_RADIUS = interactionConfig.LINE_HIT_RADIUS;
    const HANDLE_HIT_RADIUS = interactionConfig.POINT_HIT_RADIUS; // Use same hit radius for handles for now

    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const containerX = e.clientX - rect.left;
    const containerY = e.clientY - rect.top;

    let closestPointHit: SelectedPointInfo | null = null;
    let minPointDistSq = POINT_HIT_RADIUS * POINT_HIT_RADIUS;
    let closestSegmentHit: SelectedPointInfo | null = null;
    let minSegmentDist: number = LINE_HIT_RADIUS;

    const distanceToLineSegmentScreen = (px: number, py: number, x1: number, y1: number, x2: number, y2: number): number => {
        const A = px - x1; const B = py - y1; const C = x2 - x1; const D = y2 - y1;
        const dot = A * C + B * D; const lenSq = C * C + D * D;
        let param = -1; if (lenSq !== 0) param = dot / lenSq;
        let xx, yy; if (param < 0) { xx = x1; yy = y1; } else if (param > 1) { xx = x2; yy = y2; } else { xx = x1 + param * C; yy = y1 + param * D; }
        const dx = px - xx; const dy = py - yy;
        return Math.sqrt(dx * dx + dy * dy);
    };

    const pointInPolygon = (point: { x: number; y: number }, polygon: { x: number; y: number }[]): boolean => {
        let inside = false; for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x, yi = polygon[i].y; const xj = polygon[j].x, yj = polygon[j].y;
            const intersect = yi > point.y !== yj > point.y && point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi;
            if (intersect) inside = !inside;
        } return inside;
    };

    for (const measurement of measurements) {
      if (measurement.measurement_type === 'interval_region') {
        continue;
      }

      const pointsToCheck = (editedMeasurement?.id === measurement.id)
        ? editedMeasurement.points
        : optimisticPositions?.get(measurement.id) ?? measurement.points;

      // Handle Resize Handle Hits for Rectangles (priority)
      let isSelectedForHandleCheck = false;
      if (activeSelection.type === 'point' || activeSelection.type === 'figure' || activeSelection.type === 'resizeHandle' || activeSelection.type === 'label') {
        if (activeSelection.measurementId === measurement.id) {
          isSelectedForHandleCheck = true;
        }
      }
      if (editedMeasurement?.id === measurement.id) { // Also consider if it's the measurement being edited
        isSelectedForHandleCheck = true;
      }

      if (measurement.measurement_type === 'rectangle' && pointsToCheck.length === 4 && isSelectedForHandleCheck) {
        const [v0, v1, v2, v3] = pointsToCheck;
        console.log(`[findNearbyPoint] Checking handles for selected rectangle: ${measurement.id}`); // Log: Checking handles
        const handleDefinitions: { type: string, point: Point }[] = [
          { type: 'topLeft', point: v0 }, { type: 'topRight', point: v1 }, 
          { type: 'bottomRight', point: v2 }, { type: 'bottomLeft', point: v3 },
          { type: 'topCenter', point: { x: (v0.x + v1.x) / 2, y: v0.y } },
          { type: 'rightCenter', point: { x: v1.x, y: (v1.y + v2.y) / 2 } },
          { type: 'bottomCenter', point: { x: (v2.x + v3.x) / 2, y: v2.y } },
          { type: 'leftCenter', point: { x: v0.x, y: (v0.y + v3.y) / 2 } },
        ];

        for (const handle of handleDefinitions) {
          const screenHandlePoint = getScreenCoordinates(handle.point);
          const dx = containerX - screenHandlePoint.x;
          const dy = containerY - screenHandlePoint.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < (HANDLE_HIT_RADIUS * HANDLE_HIT_RADIUS)) {
            const canvasClick = getCanvasCoordinates(e);
            const selectedHandleInfo: SelectedPointInfo = {
              measurementId: measurement.id,
              handleType: handle.type as RectangleHandleType, 
              interactionType: 'resizeHandle', 
              offsetX: canvasClick.x - handle.point.x, 
              offsetY: canvasClick.y - handle.point.y,
              isFigureSelection: false, 
              pointIndex: undefined 
            };
            console.log('[findNearbyPoint] Handle HIT:', selectedHandleInfo); // Log: Handle Hit
            return selectedHandleInfo;
          }
        }
      }

      if (measurement.measurement_type !== 'edge_path') {
        // For rectangles, don't allow individual point selection, only figure/segment selection
        // For other types (not edge_path), proceed to check individual points.
        if (measurement.measurement_type !== 'rectangle') { 
          for (let i = 0; i < pointsToCheck.length; i++) {
              const point = pointsToCheck[i];
              const screenPoint = getScreenCoordinates(point);
              const dx = containerX - screenPoint.x; const dy = containerY - screenPoint.y;
              const distSq = dx * dx + dy * dy;
              if (distSq < minPointDistSq) {
                minPointDistSq = distSq;
                const canvasClick = getCanvasCoordinates(e);
                closestPointHit = { measurementId: measurement.id, pointIndex: i, offsetX: canvasClick.x - point.x, offsetY: canvasClick.y - point.y, isFigureSelection: true };
              }
          }
        }
      }

      if (pointsToCheck.length >= 2) {
        for (let i = 0; i < pointsToCheck.length; i++) {
          const isClosedShape = measurement.measurement_type === 'polygon' || measurement.measurement_type === 'area';
          const isLastPoint = i === pointsToCheck.length - 1;
          if (isLastPoint && !isClosedShape) continue;
          const p1 = pointsToCheck[i]; const p2 = isLastPoint ? pointsToCheck[0] : pointsToCheck[i + 1];
          const sp1 = getScreenCoordinates(p1); const sp2 = getScreenCoordinates(p2);
          const distance = distanceToLineSegmentScreen(containerX, containerY, sp1.x, sp1.y, sp2.x, sp2.y);
          if (distance < minSegmentDist) {
            minSegmentDist = distance;
            const canvasClick = getCanvasCoordinates(e);
            closestSegmentHit = { measurementId: measurement.id, pointIndex: undefined, offsetX: canvasClick.x - p1.x, offsetY: canvasClick.y - p1.y, isLineSegment: true, isFigureSelection: true, segmentIndex: i };
          }
        }

        // Check for interior clicks for polygons, areas, and rectangles
        if ((measurement.measurement_type === 'polygon' || measurement.measurement_type === 'area' || measurement.measurement_type === 'rectangle') && pointsToCheck.length >= 3) {
          const screenPolygon = pointsToCheck.map(p => getScreenCoordinates(p));
          if (pointInPolygon({ x: containerX, y: containerY }, screenPolygon)) {
            minSegmentDist = 0; // Prioritize interior click
            const canvasClick = getCanvasCoordinates(e);
            const firstPoint = pointsToCheck[0];
            closestSegmentHit = { measurementId: measurement.id, pointIndex: undefined, offsetX: canvasClick.x - firstPoint.x, offsetY: canvasClick.y - firstPoint.y, isLineSegment: true, segmentIndex: -1, isPolygonInterior: true, isFigureSelection: true };
          }
        }
      } 
    }

    const TIGHT_POINT_RADIUS_SQ = POINT_HIT_RADIUS / 2 * (POINT_HIT_RADIUS / 2);
    if (closestPointHit && minPointDistSq <= TIGHT_POINT_RADIUS_SQ) return closestPointHit;
    if (closestSegmentHit) return closestSegmentHit;
    if (closestPointHit) return closestPointHit;
    return null;
  }, [measurements, editedMeasurement, optimisticPositions, getScreenCoordinates, getCanvasCoordinates, interactionConfig, scale]); // Added scale

  // Helper: Core logic for finding the closest feature point (point or segment)
  const findClosestFeaturePoint = useCallback((
    checkFromCanvasPoint: Point, // Renamed from canvasMousePoint for clarity
    checkFromScreenPoint: Point, // Renamed from screenMousePoint for clarity
    snapRadius: number,
    isSnappingEnabled: boolean
  ): SnapPoint | null => {
    if (!isSnappingEnabled) return null;

    let closestFeatureCanvasPoint: Point | null = null;
    let associatedSegmentAngle: UnitVector | undefined = undefined;
    let minSnapDistSq = snapRadius * snapRadius; // This is in screen coordinates

    measurements.forEach(measurement => {
      if (measurement.measurement_type === 'interval_region') {
        return; // Skip interval_region type for snapping
      }

      let currentlyEditingId: string | undefined;
      if (activeSelection.type === 'point' || activeSelection.type === 'figure') currentlyEditingId = activeSelection.measurementId;
      if (currentlyEditingId && measurement.id === currentlyEditingId) return;
      if (activeSelection.type === 'multi-drag' && activeSelection.initialPositions.has(measurement.id)) return;
      
      const pointsToCheck = optimisticPositions?.get(measurement.id) ?? measurement.points;

      // Check Points
      pointsToCheck.forEach(canvasPoint => {
        const screenPoint = getScreenCoordinates(canvasPoint);
        const dx = checkFromScreenPoint.x - screenPoint.x;
        const dy = checkFromScreenPoint.y - screenPoint.y;
        const distSq = dx * dx + dy * dy; // Screen distance squared
        if (distSq < minSnapDistSq) {
          minSnapDistSq = distSq;
          closestFeatureCanvasPoint = canvasPoint;
        }
      });

      // Check Segments
      if (pointsToCheck.length >= 2) {
        for (let i = 0; i < pointsToCheck.length; i++) {
          const isClosedShape = measurement.measurement_type === 'polygon' || measurement.measurement_type === 'area';
          const isLastPoint = i === pointsToCheck.length - 1;
          if (isLastPoint && !isClosedShape) continue;
          const p1_canvas = pointsToCheck[i];
          const p2_canvas = isLastPoint ? pointsToCheck[0] : pointsToCheck[i + 1];
          
          // Project checkFromCanvasPoint onto the segment in canvas coordinates
          const { closestPointCanvas } = distanceToLineSegmentSqCanvas(checkFromCanvasPoint, p1_canvas, p2_canvas);
          
          // Calculate distance in screen coordinates for comparison with snapRadius
          const closestPointScreen = getScreenCoordinates(closestPointCanvas);
          const dxScreen = checkFromScreenPoint.x - closestPointScreen.x;
          const dyScreen = checkFromScreenPoint.y - closestPointScreen.y;
          const distanceScreenSq = dxScreen * dxScreen + dyScreen * dyScreen;

          if (distanceScreenSq < minSnapDistSq) {
            minSnapDistSq = distanceScreenSq;
            closestFeatureCanvasPoint = closestPointCanvas;

            // Calculate unit vector along the segment for contextual locking
            const vx = p2_canvas.x - p1_canvas.x;
            const vy = p2_canvas.y - p1_canvas.y;
            const len = Math.hypot(vx, vy);
            if (len > 0) {
              associatedSegmentAngle = { x: vx / len, y: vy / len };
            } else {
              associatedSegmentAngle = undefined;
            }
          }
        }
      }
    });

    if (closestFeatureCanvasPoint) {
      return {
        x: (closestFeatureCanvasPoint as Point).x,
        y: (closestFeatureCanvasPoint as Point).y,
        segmentAngle: associatedSegmentAngle,
      } as SnapPoint;
    }
    return null;
  }, [measurements, activeSelection, optimisticPositions, scale, getScreenCoordinates, getCanvasCoordinates, distanceToLineSegmentSqCanvas]);

  // Find snap point (for snapping to existing points/lines)
  const findSnapPoint = useCallback((
    e: React.MouseEvent<HTMLDivElement> | { clientX: number; clientY: number }, // Allow direct coordinate input
    snapRadius: number,
    isSnappingEnabled: boolean,
    // Allow passing a pre-calculated canvas point to support refinement pass
    // If provided, e is ignored for coordinate purposes.
    overrideCanvasPoint?: Point,
    axisLock?: { dir: 'horizontal' | 'vertical'; value: number }
  ): Point | null => {
    if (!isSnappingEnabled) return null;

    const canvasPointToUse = overrideCanvasPoint || getCanvasCoordinates(e);
    let screenPointToUse: Point;

    if (overrideCanvasPoint) {
      screenPointToUse = getScreenCoordinates(overrideCanvasPoint);
    } else {
      // If e is a mouse event, we need currentTarget for relative coordinates
      if ('currentTarget' in e && e.currentTarget instanceof HTMLDivElement) {
        const rect = e.currentTarget.getBoundingClientRect();
        screenPointToUse = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      } else { // e is { clientX, clientY } - assume these are already relative screen coords or convert if necessary
           // This case needs careful handling based on how {clientX, clientY} is derived.
           // For now, let's assume they are screen coords if not a full MouseEvent.
           // If they were absolute, getCanvasCoordinates would handle it, but we also need screen for findClosestFeaturePoint.
           // A robust solution might require getCanvasCoordinates to also return screen coordinates or have a separate utility.
           // For the refinement logic, overrideCanvasPoint will be used, so this path is less critical for that specific feature.
           // Let's proceed assuming that if overrideCanvasPoint is not given, 'e' contains enough info for getCanvasCoordinates and
           // we can derive screen coordinates correctly if it's a MouseEvent.
           // If 'e' is just {clientX, clientY} and these are meant to be screen coords, we'd use them directly.
           // Let's assume getCanvasCoordinates handles {clientX, clientY} relative to canvas, 
           // and we'll compute screen for this limited case if not a full event.
        const tempCanvasPoint = getCanvasCoordinates(e); // To ensure consistency if e is just {clientX, clientY}
        screenPointToUse = getScreenCoordinates(tempCanvasPoint); 
        //This is a bit circular if e is simple {clientX, clientY} meant as screen. 
        //The new function `performRefinedSnap` in `calculateInteractivePointPosition` will pass canvas point directly. 
      }
    }

    // First tier: normal snapping
    let best = findClosestFeaturePoint(
      canvasPointToUse,
      screenPointToUse,
      snapRadius,
      isSnappingEnabled
    );

    // Second tier: axis-intersection when axisLock provided
    if (axisLock) {
      const { dir, value } = axisLock;
      const radiusSq = snapRadius * snapRadius;

      measurements.forEach(m => {
        if (m.measurement_type === 'interval_region') return;
        const pts = optimisticPositions?.get(m.id) ?? m.points;
        for (let i = 0; i < pts.length - 1; i++) {
          const inter = intersectAxisWithSegment(dir, value, pts[i], pts[i + 1]);
          if (inter) {
            const sp = getScreenCoordinates(inter);
            const dx = sp.x - screenPointToUse.x;
            const dy = sp.y - screenPointToUse.y;
            const d2 = dx * dx + dy * dy;
            if (d2 <= radiusSq && (!best || d2 < ((best as any).distanceScreenSq ?? Infinity))) {
              best = { x: inter.x, y: inter.y };
            }
          }
        }
      });
    }

    return best;
  }, [getCanvasCoordinates, getScreenCoordinates, findClosestFeaturePoint, measurements, optimisticPositions, scale]);

  const spatialIndex = useSpatialIndex ? useSpatialIndex() : null;

  return {
    hoveredPointInfo,
    setHoveredPointInfo,
    findNearbyPoint,
    findSnapPoint,
  };
} 
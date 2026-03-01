import { Point } from '@app-types/image';
import { SelectedPointInfo } from '@app-types/measurement';
import { calculateDistance, calculateConstrainedPoint, CARDINAL_AXES } from '@core/utils/geometry';

// Define tool types for better type safety
export type ToolType = 'pan' | 'select' | 'zoomIn' | 'zoomOut' | 'distance' | 'angle' | 'area' | 'path' | 'polygon' | 'edge_path' | 'calibrate' | 'crop' | 'count' | 'samPolygon' | 'rectangle' | 'none';

// Central event handler class
export class MeasurementEventHandler {
  private handlers: {
    onCanvasCoordinates: (e: React.MouseEvent<HTMLDivElement>) => Point;
    onAddPoint: (point: Point) => void;
    onStartDrawing: () => void;
    onEndDrawing: () => void;
    onUpdateTempPoint: (rawMousePoint: Point | null, potentialSnapPoint: Point | null) => void;
    onCompleteMeasurement: (points: Point[], toolType: string) => void;
    onStartPan: (e: React.MouseEvent<HTMLDivElement>) => void;
    onDoPan: (e: React.MouseEvent<HTMLDivElement>) => void;
    onEndPan: () => void;
    onStartPointDrag: (pointInfo: SelectedPointInfo, startCoords: Point) => void;
    onDragPoint: (currentCoords: Point) => void;
    onEndPointDrag: () => void;
    onCheckNearbyPoint: (e: React.MouseEvent<HTMLDivElement>) => SelectedPointInfo | null;
    onFindSnapPoint: (e: React.MouseEvent<HTMLDivElement>) => Point | null;
    onSetHoveredPoint: (pointInfo: SelectedPointInfo | null) => void;
    onCompleteCalibration: (points: Point[]) => void;
    onZoom: (e: React.WheelEvent<HTMLDivElement>) => void;
    onClearSelection: () => void;
    getTempPoint: () => Point | null;
  };
  constructor(handlers: {
    onCanvasCoordinates: (e: React.MouseEvent<HTMLDivElement>) => Point;
    onAddPoint: (point: Point) => void;
    onStartDrawing: () => void;
    onEndDrawing: () => void;
    onUpdateTempPoint: (rawMousePoint: Point | null, potentialSnapPoint: Point | null) => void;
    onCompleteMeasurement: (points: Point[], toolType: string) => void;
    onStartPan: (e: React.MouseEvent<HTMLDivElement>) => void;
    onDoPan: (e: React.MouseEvent<HTMLDivElement>) => void;
    onEndPan: () => void;
    onStartPointDrag: (pointInfo: SelectedPointInfo, startCoords: Point) => void;
    onDragPoint: (currentCoords: Point) => void;
    onEndPointDrag: () => void;
    onCheckNearbyPoint: (e: React.MouseEvent<HTMLDivElement>) => SelectedPointInfo | null;
    onFindSnapPoint: (e: React.MouseEvent<HTMLDivElement>) => Point | null;
    onSetHoveredPoint: (pointInfo: SelectedPointInfo | null) => void;
    onCompleteCalibration: (points: Point[]) => void;
    onZoom: (e: React.WheelEvent<HTMLDivElement>) => void;
    onClearSelection: () => void;
    getTempPoint: () => Point | null;
  }) {
    this.handlers = handlers;
  }

  // Handle mouse down events
  handleMouseDown = (e: React.MouseEvent<HTMLDivElement>, isDrawingInteraction: boolean, points: Point[], isShiftKeyPressed: boolean | undefined, activeTool: ToolType) => {
    const clickCoords = this.handlers.onCanvasCoordinates(e);

    // Handle pan tool
    if (activeTool === 'pan') {
      e.preventDefault();
      this.handlers.onStartPan(e);
      return;
    }

    // Handle select tool (point editing)
    if (activeTool === 'select') {
      const nearbyPoint = this.handlers.onCheckNearbyPoint(e);
      if (nearbyPoint) {
        e.preventDefault();
        // Always explicitly set isFigureSelection to true for any kind of selection
        // This ensures the context panel will update for any selected element
        const enhancedInfo = {
          ...nearbyPoint,
          isFigureSelection: true
        };
        // Start drag operation with the enhanced selection info AND start coordinates
        this.handlers.onStartPointDrag(enhancedInfo, clickCoords);
        return;
      } else {
        // If no nearby point and using select tool, clear any existing selection
        // This handles clicking in empty areas to deselect

        this.handlers.onSetHoveredPoint(null);

        // Clear selection completely - this should be implemented in the parent component
        if (this.handlers.onClearSelection) {
          this.handlers.onClearSelection();
        }
      }
    }

    // Handle measurement tools
    if (this.isMeasurementTool(activeTool)) {
      if (!isDrawingInteraction) {
        // Start a new drawing interaction
        this.handlers.onStartDrawing();
        this.handlers.onAddPoint(clickCoords);
        this.handlers.onUpdateTempPoint(null, null);
      } else {
        // Add point to existing interaction
        const rawClickCoords = this.handlers.onCanvasCoordinates(e);

        // Determine the base point for adding: snapped point or raw click.
        let potentialTargetPoint = rawClickCoords;
        if (this.isSnappableTool(activeTool)) { // General snapping applied first
          const snappedPoint = this.handlers.onFindSnapPoint(e);
          if (snappedPoint) {
            potentialTargetPoint = snappedPoint;
          }
        }

        let pointToAdd = potentialTargetPoint; // Initialize with potentially snapped point

        // --- Axis Snapping/Locking Overrides ---
        // For Distance tool with Shift: uses the tempPoint which should be correctly calculated by mouseMove
        if (activeTool === 'distance' && isShiftKeyPressed && points.length === 1) {
          const axisSnappedTempPoint = this.handlers.getTempPoint();
          if (axisSnappedTempPoint) {
            pointToAdd = axisSnappedTempPoint;
          } else {
            // Fallback: apply vector-based ortho lock via util
            const firstPoint = points[0];
            pointToAdd = calculateConstrainedPoint(firstPoint, potentialTargetPoint, CARDINAL_AXES);
          }
        }
        // For Angle tool's third point with Shift: ortho-lock relative to potentialTargetPoint
        else if (activeTool === 'angle' && isShiftKeyPressed && points.length === 2) {
          const vertex = points[1]; // Second point is the vertex
          pointToAdd = calculateConstrainedPoint(vertex, potentialTargetPoint, CARDINAL_AXES);
        }
        // If no specific axis lock applies, pointToAdd remains potentialTargetPoint (already snapped or raw).

        this.handlers.onAddPoint(pointToAdd);

        // Check for tool-specific completion
        const newPoints = [...points, pointToAdd];
        let isMeasurementComplete = false;
        if (activeTool === 'calibrate' && newPoints.length === 2) {
          this.handlers.onCompleteCalibration(newPoints);
          isMeasurementComplete = true;
        } else if (activeTool === 'distance' && newPoints.length === 2) {
          this.handlers.onCompleteMeasurement(newPoints, activeTool);
          isMeasurementComplete = true;
        } else if (activeTool === 'angle' && newPoints.length === 3) {
          this.handlers.onCompleteMeasurement(newPoints, activeTool);
          isMeasurementComplete = true;
        }
        if (isMeasurementComplete) {
          // End drawing and clear temp point if measurement is finished
          this.handlers.onEndDrawing();
          this.handlers.onUpdateTempPoint(null, null);
        } else if (this.isMeasurementTool(activeTool) && !this.doesToolRequireMorePoints(activeTool, newPoints.length)) {
          // Handle cases where more points might be needed but the tool *could* be complete (e.g. path/polygon start)
          // For now, just update temp point for tools like path/polygon which complete differently
          this.handlers.onUpdateTempPoint(null, pointToAdd);
        } else if (this.isMeasurementTool(activeTool)) {
          // Still drawing, update temp point
          this.handlers.onUpdateTempPoint(null, pointToAdd);
        }
      }
    }
  };

  // Handle mouse move events
  handleMouseMove = (e: React.MouseEvent<HTMLDivElement>, isDrawingInteraction: boolean, isDraggingPoint: boolean, isCanvasDragging: boolean, points: Point[], isShiftKeyPressed: boolean | undefined, activeTool: ToolType) => {
    const currentCoords = this.handlers.onCanvasCoordinates(e);

    // Add new condition for pan with isCanvasDragging 
    if (activeTool === 'pan' && isCanvasDragging) {
      // console.log('[Mouse Move] Panning with pan tool'); 
      this.handlers.onDoPan(e);
      return;
    }

    // Keep the original condition for backward compatibility and select tool logic
    if (activeTool === 'pan' && isDraggingPoint) {
      // console.log('[Mouse Move] Panning with old method'); 
      this.handlers.onDoPan(e);
      return;
    }

    // Handle point dragging (no changes)
    if (activeTool === 'select' && isDraggingPoint) {
      this.handlers.onDragPoint(currentCoords);
      return;
    }

    // Handle hover - don't check isCanvasDragging (no impact on hover)
    if (!isDrawingInteraction && !isDraggingPoint) {
      if (activeTool === 'select') {
        const nearby = this.handlers.onCheckNearbyPoint(e);
        this.handlers.onSetHoveredPoint(nearby);
      } else {
        this.handlers.onSetHoveredPoint(null);
      }
    }

    // Handle temp point updates (no changes)
    if (isDrawingInteraction && points.length > 0) {
      const toolRequiresMorePoints = this.doesToolRequireMorePoints(activeTool, points.length);
      if (toolRequiresMorePoints) {
        // Determine the base for the temp point: snapped point or current cursor.
        let potentialTempPointTarget = currentCoords;
        if (this.isSnappableTool(activeTool)) {
          const snappedPoint = this.handlers.onFindSnapPoint(e);
          if (snappedPoint) {
            potentialTempPointTarget = snappedPoint;
          }
        }

        // Initialize finalTempPoint with this base (snapped or current mouse).
        let finalTempPoint = potentialTempPointTarget;

        // --- Axis Snapping Logic for Distance (Shift Key) ---
        // Applied to potentialTempPointTarget
        if (activeTool === 'distance' && isShiftKeyPressed && points.length === 1) {
          const firstPoint = points[0];
          finalTempPoint = calculateConstrainedPoint(firstPoint, potentialTempPointTarget, CARDINAL_AXES);
        }
        // Apply axis locking for angle tool's third point when Shift is pressed
        // Applied to potentialTempPointTarget
        else if (activeTool === 'angle' && isShiftKeyPressed && points.length === 2) {
          const vertex = points[1]; // Second point is the vertex
          finalTempPoint = calculateConstrainedPoint(vertex, potentialTempPointTarget, CARDINAL_AXES);
        }
        // If no axis lock applied, finalTempPoint remains potentialTempPointTarget (snapped or current mouse)
        this.handlers.onUpdateTempPoint(null, finalTempPoint);
      } else if (!toolRequiresMorePoints && activeTool === 'polygon') {
        // Keep updating temp point for polygon/area even if closable
        this.handlers.onUpdateTempPoint(null, currentCoords);
      }
    }
  };

  // Handle mouse up events
  handleMouseUp = (e: React.MouseEvent<HTMLDivElement>, isDrawingInteraction: boolean, isDraggingPoint: boolean, isCanvasDragging: boolean, points: Point[], isShiftKeyPressed: boolean | undefined, activeTool: ToolType) => {
    // Add new condition for pan with isCanvasDragging
    if (activeTool === 'pan' && isCanvasDragging) {
      this.handlers.onEndPan();
      return;
    }

    // Keep the original condition for backward compatibility and select tool logic
    if (activeTool === 'pan' && isDraggingPoint) {
      this.handlers.onEndPan();
      return;
    }

    // Handle point drag end (no changes)
    if (activeTool === 'select' && isDraggingPoint) {
      this.handlers.onEndPointDrag();
      return;
    }

    // Rest of the method unchanged
    if (isDrawingInteraction && this.isMeasurementTool(activeTool)) {
      // Check for polygon/area closure
      if (activeTool === 'polygon' && points.length >= 3) {
        const firstPoint = points[0];
        const currentTempPoint = this.handlers.getTempPoint();
        if (currentTempPoint) {
          const distToStart = calculateDistance(firstPoint, currentTempPoint);
          if (distToStart < 10) {
            // Threshold to close the polygon

            // Complete with the first point to close the loop
            this.handlers.onCompleteMeasurement([...points, firstPoint], activeTool);
            this.handlers.onEndDrawing();
            this.handlers.onUpdateTempPoint(null, null);
            return;
          }
        }
      }
    }

    // If no specific action was taken, ensure temp point is cleared if we're not drawing
    if (!isDrawingInteraction) {
      this.handlers.onUpdateTempPoint(null, null);
    }
  };

  // Handle double click events
  handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>, isDrawingInteraction: boolean, points: Point[], activeTool: ToolType) => {
    // Complete path on double click
    if (activeTool === 'path') {
      if (points.length >= 2) {
        // Remove the last point added by the second mousedown before completing
        const pointsToComplete = points.slice(0, -1);
        this.handlers.onCompleteMeasurement(pointsToComplete, activeTool);
      } else {}
      this.handlers.onEndDrawing();
      e.preventDefault();
    }
    // Complete polygon on double click
    else if (activeTool === 'polygon') {
      if (points.length >= 3) {
        // Remove the last point added by the second click of the double-click
        const pointsToComplete = points.slice(0, -1);
        this.handlers.onCompleteMeasurement(pointsToComplete, activeTool);
      } else {}
      this.handlers.onEndDrawing();
      e.preventDefault();
    }
  };

  // Handle wheel events for zooming
  handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault(); // Prevent default page scroll
    // Pass the entire event object to the handler
    this.handlers.onZoom(e);
  };

  // Handle mouse leave events
  handleMouseLeave = () => {
    // End any active interactions
    this.handlers.onEndPan();
    this.handlers.onSetHoveredPoint(null);
    // Optionally end drawing interactions
  };

  // Helper methods
  private isMeasurementTool(tool: ToolType): boolean {
    return ['distance', 'angle', 'path', 'polygon', 'calibrate'].includes(tool);
  }
  private isSnappableTool(tool: ToolType): boolean {
    return ['distance', 'angle', 'path', 'polygon'].includes(tool);
  }
  private doesToolRequireMorePoints(tool: ToolType, currentPointCount: number): boolean {
    switch (tool) {
      case 'distance':
        return currentPointCount < 2;
      case 'angle':
        // Angle requires 3 points: first point, vertex, and third point
        // When third point is being placed, user can press Shift to lock to horizontal or vertical axis
        return currentPointCount < 3;
      case 'calibrate':
        return currentPointCount < 2;
      case 'path':
      case 'polygon':
        return true;
      // These tools support arbitrary number of points
      default:
        return false;
    }
  }
}
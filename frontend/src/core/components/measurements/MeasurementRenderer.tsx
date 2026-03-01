import React, { useMemo } from 'react';
import { SelectedPointInfo, Calibration, RenderableMeasurementData } from '@app-types/measurement';
import { Point } from '@app-types/image';
import FigureRenderer from '@core/components/measurements/figures/FigureFactory';

interface MeasurementRendererProps {
  measurement: RenderableMeasurementData;
  scale: number;
  isSelected: boolean; // Now represents overall selection
  selectedPointInfo: SelectedPointInfo | null; // For single point selection highlight
  hoveredPoint: SelectedPointInfo | null; // Reverted back to SelectedPointInfo
  isDraggingPoint: boolean; // General drag flag (for single point/figure drag)
  activeTool: string;
  isActiveMeasurement?: boolean;
  isCalibrationLine?: boolean;
  calibration: Calibration | null;
  onSelectFigure?: (measurementId: string) => void;

  // --- Multi-drag props --- 
  isBeingMultiDragged: boolean; // Indicates if THIS figure is part of a multi-drag
  optimisticPositions: Map<string, Point[]> | null; // Holds positions during multi-drag
  multiDragJustFinishedRef: React.RefObject<boolean>;
  
  // --- Label interaction props ---
  onLabelDragStart?: (measurementId: string, offsetX: number, offsetY: number) => void;
  onLabelDrag?: (measurementId: string, offsetX: number, offsetY: number) => void;
  onLabelDragEnd?: (measurementId: string, offsetX: number, offsetY: number) => void;
  isLabelBeingDragged?: boolean;
  areLabelsGloballyVisible?: boolean;
}
const MeasurementRenderer: React.FC<MeasurementRendererProps> = props => {
  const {
    measurement,
    scale,
    isSelected,
    selectedPointInfo,
    hoveredPoint,
    isDraggingPoint,
    // Keep for single point/figure drag state
    activeTool,
    isActiveMeasurement,
    isCalibrationLine,
    calibration,
    onSelectFigure,
    // --- Destructure multi-drag props --- 
    isBeingMultiDragged,
    optimisticPositions: localOptimisticPositions,
    // Rename to avoid conflict
    multiDragJustFinishedRef,
    // --- Label interaction props ---
    onLabelDragStart,
    onLabelDrag,
    onLabelDragEnd,
    isLabelBeingDragged,
    areLabelsGloballyVisible
  } = props;

  // Determine points to render:
  // If multi-dragging THIS measurement, use optimistic points. Otherwise, use base points.
  const pointsToRender = useMemo(() => {
    if (isBeingMultiDragged && localOptimisticPositions && localOptimisticPositions.has(measurement.id)) {
      // console.log(`[MeasurementRenderer ${measurement.id}] Using optimistic points.`);
      return localOptimisticPositions.get(measurement.id)!; // Use non-null assertion, should exist if isBeingMultiDragged
    } else {
      // console.log(`[MeasurementRenderer ${measurement.id}] Using measurement.points.`);
      return measurement.points;
    }
  }, [isBeingMultiDragged, localOptimisticPositions, measurement.id, measurement.points]);
  const measurementToRender = useMemo(() => ({
    ...measurement,
    points: pointsToRender
  }), [measurement, pointsToRender]);

  // Helper functions to pass down to specific renderers
  const isPointSelected = (pointIndex: number): boolean => {
    return !!selectedPointInfo && selectedPointInfo.measurementId === measurement.id && !selectedPointInfo.isLineSegment && selectedPointInfo.pointIndex === pointIndex;
  };
  const isPointHovered = (pointIndex: number): boolean => {
    // Only show hover if not dragging and select tool is active
    // Don't highlight points when hovering over a line segment
    return !!hoveredPoint && !isDraggingPoint && activeTool === 'select' && !hoveredPoint.isLineSegment && hoveredPoint.measurementId === measurement.id && hoveredPoint.pointIndex === pointIndex;
  };

  // Determine if this entire figure is being hovered over (any part of it)
  const isFigureHovered = hoveredPoint?.measurementId === measurement.id;

  // Debug selected state
  React.useEffect(() => {}, [isSelected, selectedPointInfo, measurement.id]);

  // Set cursor style based on context
  const getCursorStyle = () => {
    if (isSelected) {
      return 'default';
    }
    if (activeTool === 'select') {
      if (hoveredPoint?.isLineSegment || hoveredPoint?.isPolygonInterior) {
        return 'move'; // Show move cursor when hovering over a line segment or inside polygon
      } else if (hoveredPoint) {
        return 'pointer'; // Show pointer cursor when hovering over a point
      }
    }
    return 'default';
  };

  // Handle click events on the figure elements
  const handleFigureClick = (e: React.MouseEvent) => {
    // Add comprehensive event debugging 

    // Special handling for LINE elements - they need different event handling
    if (e.target && (e.target as SVGElement).tagName) {
      const tagName = (e.target as SVGElement).tagName.toUpperCase();
      const isSvgShapeElement = ['LINE', 'CIRCLE', 'RECT', 'PATH', 'POLYGON', 'POLYLINE'].includes(tagName);
      if (isSvgShapeElement) {
        // CRITICAL FIX: If multidrag is already active, always stop propagation
        if (isBeingMultiDragged) {
          e.stopPropagation();
          e.preventDefault();
          return;
        }
      }
    }

    // --- Check ref before processing click --- 
    if (multiDragJustFinishedRef.current) {
      return; // Ignore click immediately after multi-drag release
    }
    // --- End check ---

    // Only process clicks if we have a selection callback and the select tool is active
    if (onSelectFigure && activeTool === 'select') {
      // This makes the event bubble ONLY to the parent SVG container and not to the canvas
      // which is vital for preventing event confusion with multi-drags
      e.stopPropagation();

      // Call the selection callback

      onSelectFigure(measurement.id);
    }
  };

  // Use the new FigureRenderer for all measurement types
  return <g key={measurement.id} className={`figure ${isSelected ? 'selected' : ''} ${isBeingMultiDragged ? 'multi-dragged' : ''}`} style={{
    transformOrigin: 'center',
    opacity: isBeingMultiDragged || isFigureHovered ? 1 : 0.8,
    pointerEvents: isBeingMultiDragged ? "none" : "auto"
    // transform: dragTransform // --- REMOVED ---
  }} onMouseEnter={e => {
    // Implement hover logic if needed
  }} onMouseLeave={e => {
    // Implement hover logic if needed
  }} onClick={handleFigureClick}>
      {/* Additional styling to ensure line elements don't intercept events */}
      <style>
        {`.multi-dragged line {
          pointer-events: none !important;
        }`}
      </style>
      
      <FigureRenderer 
        measurement={measurementToRender} // Pass measurement with potentially updated points
        scale={scale} 
        isSelected={isSelected} // Use the direct prop for selection highlight
        isPointSelected={isPointSelected} 
        isPointHovered={isPointHovered} 
        isActiveMeasurement={isActiveMeasurement} 
        isCalibrationLine={isCalibrationLine} 
        calibration={calibration} 
        cursorStyle={getCursorStyle()} 
        isFigureHovered={isFigureHovered}
        // Label interaction props
        onLabelDragStart={onLabelDragStart}
        onLabelDrag={onLabelDrag}
        onLabelDragEnd={onLabelDragEnd}
        isLabelBeingDragged={isLabelBeingDragged}
        areLabelsGloballyVisible={areLabelsGloballyVisible}
        isSelectToolActive={activeTool === 'select'}
      />
    </g>;
};
export default MeasurementRenderer;
import React from 'react';
import { Point } from '@app-types/image';
import { Measurement, SelectedPointInfo, Selection, PointSelection, FigureSelection } from '@app-types/measurement';
import styles from '@core/components/image/SnappingIndicator.module.css';

interface SnappingIndicatorProps {
  isSnappingEnabled: boolean;
  isDrawingInteraction: boolean;
  isDraggingPoint: boolean;
  tempPoint: Point | null;
  editedMeasurement: Measurement | null;
  selectedPointInfo: SelectedPointInfo | null;
  snapRadius: number;
  scale: number;
  activeSelection?: Selection;
}
const SnappingIndicator: React.FC<SnappingIndicatorProps> = ({
  isSnappingEnabled,
  isDrawingInteraction,
  isDraggingPoint,
  tempPoint,
  editedMeasurement,
  selectedPointInfo,
  snapRadius,
  scale,
  activeSelection
}) => {
  if (!isSnappingEnabled) return null;

  // Only show indicator when drawing or dragging a point
  const isPointDrag =
    isDraggingPoint &&
    editedMeasurement &&
    selectedPointInfo &&
    (activeSelection?.type === 'point' || selectedPointInfo.pointIndex !== undefined);

  const shouldShow =
    (isDrawingInteraction && tempPoint) || isPointDrag;
  if (!shouldShow) return null;

  // Determine center point of snap radius
  let centerPoint: Point | null = null;
  if (isDrawingInteraction && tempPoint) {
    centerPoint = tempPoint;
  } else if (isPointDrag && editedMeasurement) {
    // First check the new selection system if available
    if (activeSelection && activeSelection.type === 'point') {
      const pointSelection = activeSelection as PointSelection;
      centerPoint = editedMeasurement.points[pointSelection.pointIndex];
    } else if (selectedPointInfo && selectedPointInfo.pointIndex !== undefined) {
      centerPoint = editedMeasurement.points[selectedPointInfo.pointIndex];
    }
  }
  if (!centerPoint) return null;

  // Calculate radius in canvas coordinates (accounting for zoom scale)
  const radiusInCanvasUnits = snapRadius / scale;
  return <circle cx={centerPoint.x} cy={centerPoint.y} r={radiusInCanvasUnits} fill="rgba(0, 100, 255, 0.1)" // Light blue semi-transparent fill
  stroke="rgba(0, 100, 255, 0.3)" // Faint blue stroke
  strokeWidth={1 / scale} // Keep stroke width visually constant regardless of zoom
  className={styles.snapIndicatorCircle} // Use className instead of style
  />;
};
export default SnappingIndicator;
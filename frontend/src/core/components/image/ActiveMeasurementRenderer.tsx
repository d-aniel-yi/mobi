import React from 'react';
import type { Point, ImageMetadata } from '@app-types/image';
import type { Measurement, MeasurementType, Calibration } from '@app-types/measurement';
import MeasurementRenderer from '@core/components/measurements/MeasurementRenderer';
import { recalculateMeasurementValue } from '@core/utils/measurementUtils';
import type { RenderableMeasurementData } from '@app-types/measurement';

// Type aliases for measurement labels
const TOOL_TYPE_ALIASES: {
  [key: string]: string;
} = {
  distance: 'dist',
  angle: 'ang',
  area: 'area',
  path: 'path',
  polygon: 'poly',
  calibrate: 'calib',
  rectangle: 'rect'
};

// Default colors for measurements
const ACTIVE_MEASUREMENT_COLOR = '#FFA500'; // Orange

interface ActiveMeasurementRendererProps {
  activeTool: string;
  isDrawingInteraction: boolean;
  points: Point[];
  tempPoint: Point | null;
  tempShapePoints?: Point[] | null;
  scale: number;
  currentImage: ImageMetadata | null;
  measurements: Measurement[];
  calibration: Calibration | null;
}
const ActiveMeasurementRenderer: React.FC<ActiveMeasurementRendererProps> = ({
  activeTool,
  isDrawingInteraction,
  points,
  tempPoint,
  tempShapePoints,
  scale,
  currentImage,
  measurements,
  calibration
}) => {
  // --- Create dummy ref at top level --- 
  const dummyRef = React.useRef(false);
  // --- 

  // Don't render anything if not drawing or no points
  if (!isDrawingInteraction || points.length === 0 || !currentImage?.id) {
    return null;
  }

  // Handle rectangle preview specifically
  if (activeTool === 'rectangle' && tempShapePoints && tempShapePoints.length === 4) {
    const provisionalLabel = `${TOOL_TYPE_ALIASES['rectangle'] || 'rect'}-${measurements.filter(m => m.image_id === currentImage.id).length + 1}`;
    const tempRectMeasurement: RenderableMeasurementData = {
      id: 'temp-rectangle-preview',
      image_id: currentImage.id,
      measurement_type: 'rectangle',
      points: tempShapePoints,
      value: 0,
      unit: 'px',
      label: provisionalLabel,
      color: ACTIVE_MEASUREMENT_COLOR,
      figure_metadata: { isPreview: true },
      hideLabelDuringPlacement: true
    };
    return <MeasurementRenderer 
        key="temp-rectangle-preview" 
        measurement={tempRectMeasurement} 
        scale={scale} 
        isSelected={false} 
        selectedPointInfo={null} 
        hoveredPoint={null} 
        isDraggingPoint={false} 
        activeTool={activeTool} 
        isActiveMeasurement={true} 
        isCalibrationLine={false} 
        calibration={calibration} 
        isBeingMultiDragged={false} 
        optimisticPositions={null}
        multiDragJustFinishedRef={dummyRef} 
    />;
  }

  // Handle other measurement tools or if tempPoint is the primary preview source
  if (tempPoint) {
    // Include all placed points plus the current temp point
    const allPoints = [...points, tempPoint];

    // Calculate value based on tool type and calibration
    let value = 0;
    let unit = 'px';
    const calculationPointsNeeded = activeTool === 'distance' ? 2 : activeTool === 'angle' ? 3 : activeTool === 'path' ? 2 : activeTool === 'polygon' ? 3 : 0;
    if (calculationPointsNeeded > 0 && allPoints.length >= calculationPointsNeeded) {
      const calculated = recalculateMeasurementValue({
        points: allPoints,
        measurement_type: activeTool as MeasurementType
      }, calibration);
      value = calculated.value;
      unit = calculated.unit;
    } else if (activeTool === 'polygon') {
      unit = calibration ? `${calibration.unit}²` : 'px²';
    } else if (activeTool === 'angle') {
      unit = '°';
    }

    // Create provisional label
    const currentMeasurementsCount = measurements.filter(m => m.image_id === currentImage.id).length;
    const labelPrefix = TOOL_TYPE_ALIASES[activeTool as MeasurementType] || activeTool;
    const provisionalLabel = `${labelPrefix}-${currentMeasurementsCount + 1}`;

    // Determine if the label should be hidden during placement
    let shouldHideLabel = true; // Default to hiding the label when actively drawing

    // Exception for 'path' tool: show label after the first point is placed
    // REMOVED: No longer an exception, path tool labels will also be hidden during active drawing by default.
    // if (activeTool === 'path' && points.length >= 1) {
    //   shouldHideLabel = false;
    // }
    // Note: The 'rectangle' tool's active drawing preview is handled in a separate block
    // and does not set hideLabelDuringPlacement, allowing its label to be visible during drag.

    const tempMeasurement: RenderableMeasurementData = {
      id: 'temp-measurement',
      image_id: currentImage.id,
      measurement_type: activeTool as MeasurementType,
      points: allPoints,
      value: value,
      unit: unit,
      label: provisionalLabel,
      color: ACTIVE_MEASUREMENT_COLOR,
      hideLabelDuringPlacement: shouldHideLabel // Set the flag
    };
    return <MeasurementRenderer 
        key="temp-measurement" 
        measurement={tempMeasurement} 
        scale={scale} 
        isSelected={false} 
        selectedPointInfo={null} 
        hoveredPoint={null} 
        isDraggingPoint={false} 
        activeTool={activeTool} 
        isActiveMeasurement={true} 
        isCalibrationLine={activeTool === 'calibrate'} 
        calibration={calibration} 
        isBeingMultiDragged={false} 
        optimisticPositions={null}
        multiDragJustFinishedRef={dummyRef} 
    />;
  }
  return null;
};
export default ActiveMeasurementRenderer;
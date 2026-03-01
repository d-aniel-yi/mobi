import React from 'react';
import SavedMeasurementsRenderer from '@core/components/image/SavedMeasurementsRenderer';
import ActiveMeasurementRenderer from '@core/components/image/ActiveMeasurementRenderer';
import { Measurement, SelectedPointInfo, Calibration, Selection } from '@app-types/measurement';
import { ImageMetadata, Point, DragDelta } from '@app-types/image';
import { MeasurementOptimisticPositions } from '@core/hooks/useMeasurementTools'; // Assuming this type exists

interface MeasurementLayerProps {
  // Data
  currentImage: ImageMetadata | null;
  measurements: Measurement[];
  calibration: Calibration | null;
  points: Point[]; // For active measurement
  tempPoint: Point | null; // For active measurement
  tempShapePoints?: Point[] | null; // Added for rectangle preview

  // State
  activeTool: string;
  isDrawingInteraction: boolean;
  isImageReady: boolean; // To conditionally render saved measurements
  selectedMeasurementIds: string[];
  selectedPointInfo: SelectedPointInfo | null;
  hoveredPoint: SelectedPointInfo | null;
  isDraggingPoint: boolean;
  editedMeasurement: Measurement | null;
  optimisticPositions: MeasurementOptimisticPositions | null;
  multiDragDelta: DragDelta | null;
  
  // Label interaction
  areLabelsGloballyVisible?: boolean;
  activeSelection: Selection;
  setActiveSelection: (selection: Selection) => void;

  // Rendering Context
  scale: number;
  canvasPosition: Point;
  containerWidth: number;
  containerHeight: number;

  // Callbacks / Refs (for SavedMeasurementsRenderer)
  onSelectMeasurement: (info: SelectedPointInfo) => void;
  multiDragJustFinishedRef: React.RefObject<boolean>;
}

const MeasurementLayer: React.FC<MeasurementLayerProps> = ({
  // Data
  currentImage,
  measurements,
  calibration,
  points,
  tempPoint,
  tempShapePoints,

  // State
  activeTool,
  isDrawingInteraction,
  isImageReady,
  selectedMeasurementIds,
  selectedPointInfo,
  hoveredPoint,
  isDraggingPoint,
  editedMeasurement,
  optimisticPositions,
  multiDragDelta,
  
  // Label interaction
  areLabelsGloballyVisible = true,
  activeSelection,
  setActiveSelection,

  // Rendering Context
  scale,
  canvasPosition,
  containerWidth,
  containerHeight,

  // Callbacks / Refs
  onSelectMeasurement,
  multiDragJustFinishedRef
}) => {
  return (
    <>
      {/* Render SAVED measurements */}
      {isImageReady && (
        <SavedMeasurementsRenderer
          currentImage={currentImage}
          measurements={measurements}
          scale={scale}
          canvasPosition={canvasPosition}
          containerWidth={containerWidth}
          containerHeight={containerHeight}
          selectedPointInfo={selectedPointInfo}
          hoveredPoint={hoveredPoint}
          isDraggingPoint={isDraggingPoint}
          editedMeasurement={editedMeasurement}
          activeTool={activeTool}
          calibration={calibration}
          onSelectMeasurement={onSelectMeasurement}
          selectedMeasurementIds={selectedMeasurementIds}
          optimisticPositions={optimisticPositions}
          multiDragDelta={multiDragDelta}
          multiDragJustFinishedRef={multiDragJustFinishedRef}
          activeSelection={activeSelection}
          setActiveSelection={setActiveSelection}
          areLabelsGloballyVisible={areLabelsGloballyVisible}
        />
      )}

      {/* Render ACTIVE (in-progress) measurement */}
      <ActiveMeasurementRenderer
        activeTool={activeTool}
        isDrawingInteraction={isDrawingInteraction}
        points={points}
        tempPoint={tempPoint}
        tempShapePoints={tempShapePoints}
        scale={scale}
        currentImage={currentImage}
        measurements={measurements} // Pass for context if needed by ActiveMeasurementRenderer
        calibration={calibration}
      />
    </>
  );
};

export default React.memo(MeasurementLayer); 
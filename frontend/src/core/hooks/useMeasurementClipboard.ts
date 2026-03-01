import { useCallback } from 'react';
import { useAppDispatch, useAppSelector } from '@core/hooks/redux';
import { Measurement, MeasurementCreate } from '@app-types/measurement';
import { Point } from '@app-types/image';
import { getMeasurementBoundingBox } from '@core/utils/geometry';
import {
  setMeasurementClipboard,
  pasteMeasurementsFromClipboard,
  MeasurementClipboard // Import the type
} from '@core/store/slices/currentImageSlice';
import { useMeasurementSelectionContext } from '@core/components/layout/Layout';

interface UseMeasurementClipboardArgs {
  measurements: Measurement[];
  selectedMeasurementIds: string[];
  currentImageId: string | null; // Needed for pasting
  lastMouseSvgPos: Point | null; // Needed for copy/paste reference
}

export function useMeasurementClipboard({
  measurements,
  selectedMeasurementIds,
  currentImageId,
  lastMouseSvgPos,
}: UseMeasurementClipboardArgs) {
  const dispatch = useAppDispatch();
  const measurementClipboard = useAppSelector(state => state.currentImage.measurementClipboard);
  const { setMultipleMeasurements } = useMeasurementSelectionContext();

  const handleCopy = useCallback(() => {
    if (selectedMeasurementIds.length === 0) {
      console.warn('[Copy] No measurements selected.');
      return;
    }

    const selectedMeasurements = measurements.filter(m => selectedMeasurementIds.includes(m.id));
    if (selectedMeasurements.length === 0) {
      console.warn('[Copy] Selected IDs not found in measurements state.');
      return;
    }

    let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
    selectedMeasurements.forEach(m => {
      const bbox = getMeasurementBoundingBox(m);
      if (bbox) {
        minX = Math.min(minX, bbox.minX);
        minY = Math.min(minY, bbox.minY);
        maxX = Math.max(maxX, bbox.maxX);
        maxY = Math.max(maxY, bbox.maxY);
      }
    });

    if (!isFinite(minX)) {
      console.warn('[Copy] Could not calculate bounding box for selected items.');
      return;
    }

    const referencePoint: Point = {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
    };
    const mousePosAtCopy = lastMouseSvgPos || { x: 0, y: 0 }; // Use last known position or default
    const copyOffset: Point = {
      x: referencePoint.x - mousePosAtCopy.x,
      y: referencePoint.y - mousePosAtCopy.y,
    };

    const clipboardData: MeasurementClipboard = {
      measurements: selectedMeasurements,
      referencePoint,
      copyOffset,
    };

    dispatch(setMeasurementClipboard(clipboardData));
    console.log('[Copy] Copied measurements to clipboard:', clipboardData);

  }, [dispatch, measurements, selectedMeasurementIds, lastMouseSvgPos]);

  const handlePaste = useCallback(async () => {
    if (!measurementClipboard) {
      console.warn('[Paste] Clipboard is empty.');
      return;
    }
    if (!currentImageId) {
      console.warn('[Paste] No current image selected for paste operation.');
      return;
    }

    const mousePosAtPaste = lastMouseSvgPos || { x: 0, y: 0 }; // Use last known position or default
    const {
      measurements: clipboardMeasurements,
      referencePoint,
      copyOffset,
    } = measurementClipboard;

    const targetRefX = mousePosAtPaste.x + copyOffset.x;
    const targetRefY = mousePosAtPaste.y + copyOffset.y;
    const deltaX = targetRefX - referencePoint.x;
    const deltaY = targetRefY - referencePoint.y;

    const newMeasurementsData: MeasurementCreate[] = clipboardMeasurements.map((m: Measurement) => {
      const translatedPoints = m.points.map((p: Point) => ({
        x: p.x + deltaX,
        y: p.y + deltaY,
      }));
      const translatedControlPoints = m.control_points
        ? m.control_points.map((cp: Point) => ({ x: cp.x + deltaX, y: cp.y + deltaY }))
        : undefined;

      return {
        measurement_type: m.measurement_type,
        image_id: currentImageId, // Use the CURRENT image ID
        tool_mode: m.tool_mode,
        control_points: translatedControlPoints,
        points: translatedPoints,
        label: `${m.label || TOOL_TYPE_ALIASES[m.measurement_type] || m.measurement_type} (Copy)`,
        value: m.value,
        unit: m.unit,
        color: m.color,
      };
    });

    if (newMeasurementsData.length > 0) {
      // Await the thunk to get the response
      const resultAction = await dispatch(pasteMeasurementsFromClipboard(newMeasurementsData));
      // Check if fulfilled and extract IDs
      if (pasteMeasurementsFromClipboard.fulfilled.match(resultAction)) {
        const response = resultAction.payload;
        if (response?.success && response.data) {
          const newIds = response.data.map((m: Measurement) => m.id);
          setMultipleMeasurements(newIds);
        }
      }
      console.log('[Paste] Pasting measurements:', newMeasurementsData);
      // Optionally clear clipboard after initiating paste
      // dispatch(clearMeasurementClipboard());
    }

  }, [dispatch, measurementClipboard, currentImageId, lastMouseSvgPos, setMultipleMeasurements]);

  return {
    handleCopy,
    handlePaste,
    measurementClipboard // Optionally return state if needed elsewhere
  };
}

// Helper or constant needed by the hook
const TOOL_TYPE_ALIASES: { [key: string]: string } = {
  distance: 'dist',
  angle: 'ang',
  area: 'area',
  path: 'path',
  polygon: 'poly',
  calibrate: 'calib'
}; 
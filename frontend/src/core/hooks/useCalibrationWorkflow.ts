import { useState, useCallback } from 'react';
import { Point } from '@app-types/image';
import { AppDispatch } from '@core/store';
import { saveImageScale, setCalibrationLinePoints } from '@core/store/slices/currentImageSlice';
import { calculateDistance } from '@core/utils/geometry';

interface UseCalibrationWorkflowArgs {
  currentImageId: string | null;
  dispatch: AppDispatch;
}

export function useCalibrationWorkflow({
  currentImageId,
  dispatch,
}: UseCalibrationWorkflowArgs) {
  const [calibrationLinePixels, setCalibrationLinePixels] = useState<Point[] | null>(null);
  const [showCalibrationDialog, setShowCalibrationDialog] = useState<boolean>(false);

  // Calculate pixel length derived state for the dialog
  const pixelLengthForDialog = calibrationLinePixels && calibrationLinePixels.length === 2
    ? calculateDistance(calibrationLinePixels[0], calibrationLinePixels[1])
    : null;

  // Called by MeasurementEventHandler when user finishes drawing calibration line
  const completeCalibrationDrawing = useCallback((points: Point[]) => {
    if (points.length === 2) {
      setCalibrationLinePixels(points);
      setShowCalibrationDialog(true); // Open dialog automatically
      // Store points in Redux for potential use elsewhere (e.g., settings panel)
      dispatch(setCalibrationLinePoints(points)); 
    } else {
      console.warn('[completeCalibrationDrawing] Called with incorrect number of points:', points.length);
      setCalibrationLinePixels(null);
      setShowCalibrationDialog(false);
    }
  }, [dispatch]);

  // Called when the calibration dialog is submitted
  const submitCalibration = useCallback((realWorldValue: number, unit: string) => {
    if (calibrationLinePixels && calibrationLinePixels.length === 2 && currentImageId && pixelLengthForDialog) {
      dispatch(saveImageScale({
        imageId: currentImageId,
        pixelLength: pixelLengthForDialog,
        realWorldValue,
        unit,
      })).unwrap().catch(error => {
        console.error('Failed to save scale:', error);
        // Optionally: Keep dialog open and show error?
      });
    } else {
      console.error('[submitCalibration] Cannot submit scale - invalid state', {
        calibrationLinePixels,
        currentImageId,
        pixelLengthForDialog,
      });
    }
    // Close dialog and clear line regardless of success/failure for now
    setShowCalibrationDialog(false);
    setCalibrationLinePixels(null);
    dispatch(setCalibrationLinePoints(null)); // Clear Redux state too

  }, [dispatch, currentImageId, calibrationLinePixels, pixelLengthForDialog]);

  // Called when the calibration dialog is closed/cancelled
  const closeCalibrationDialog = useCallback(() => {
    setShowCalibrationDialog(false);
    setCalibrationLinePixels(null);
    // Clear Redux state if dialog is cancelled
    dispatch(setCalibrationLinePoints(null)); 
  }, [dispatch]);

  return {
    // State
    calibrationLinePixels,
    showCalibrationDialog,
    pixelLengthForDialog,
    // Handlers
    completeCalibrationDrawing, // Renamed from completeCalibration for clarity
    submitCalibration,          // Renamed from handleCalibrationSubmit
    closeCalibrationDialog,     // Renamed from handleCalibrationClose
    // Explicit setters if needed externally (less common)
    // setCalibrationLinePixels, 
    // setShowCalibrationDialog, 
  };
} 
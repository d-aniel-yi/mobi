import { Point } from '@app-types/image';
import { CurrentImageState } from '@app-types/state';
import currentImageReducer, {
  cancelActiveMeasurement,
  selectIsMeasurementActive,
  setCalibrationLinePoints, // For testing initial state setup if needed
} from './currentImageSlice'; // Assuming actions and selectors are exported from here

describe('currentImageSlice', () => {
  const initialState: CurrentImageState = {
    currentImage: null,
    measurements: [],
    calibration: null,
    isFetchingMeasurements: false,
    calibrationLinePoints: null,
    selectedMeasurementIds: [],
    measurementClipboard: null,
    activeMeasurementPoints: null,
  };

  // Test Case 2.1 (Reducer): cancelActiveMeasurement
  describe('cancelActiveMeasurement reducer', () => {
    it('should set activeMeasurementPoints and calibrationLinePoints to null', () => {
      const previousState: CurrentImageState = {
        ...initialState,
        activeMeasurementPoints: [{ x: 1, y: 1 } as Point],
        calibrationLinePoints: [{ x: 2, y: 2 } as Point],
      };

      const newState = currentImageReducer(previousState, cancelActiveMeasurement());

      expect(newState.activeMeasurementPoints).toBeNull();
      expect(newState.calibrationLinePoints).toBeNull();
    });

    it('should correctly set points to null even if they were already null', () => {
      const previousState: CurrentImageState = {
        ...initialState,
        activeMeasurementPoints: null,
        calibrationLinePoints: null,
      };

      const newState = currentImageReducer(previousState, cancelActiveMeasurement());

      expect(newState.activeMeasurementPoints).toBeNull();
      expect(newState.calibrationLinePoints).toBeNull();
    });
  });

  // Test Case 2.2 (Selector): selectIsMeasurementActive
  describe('selectIsMeasurementActive selector', () => {
    it('should return true if activeMeasurementPoints is not null', () => {
      const testState = {
        currentImage: {
          ...initialState,
          activeMeasurementPoints: [{ x: 1, y: 1 } as Point],
        },
        // ... other slices if your RootState is structured like this
      } as any; // Use 'any' for simplicity if RootState is complex, or mock RootState

      expect(selectIsMeasurementActive(testState)).toBe(true);
    });

    it('should return false if activeMeasurementPoints is null', () => {
      const testState = {
        currentImage: {
          ...initialState,
          activeMeasurementPoints: null,
        },
      } as any;

      expect(selectIsMeasurementActive(testState)).toBe(false);
    });
  });

  // Example test for another reducer (setCalibrationLinePoints) to show how it affects activeMeasurementPoints
  describe('setCalibrationLinePoints reducer', () => {
    it('should set both calibrationLinePoints and activeMeasurementPoints', () => {
      const pointsToSet: Point[] = [{ x: 10, y: 20 }];
      const newState = currentImageReducer(initialState, setCalibrationLinePoints(pointsToSet));
      expect(newState.calibrationLinePoints).toEqual(pointsToSet);
      expect(newState.activeMeasurementPoints).toEqual(pointsToSet);
    });

    it('should set both to null if null is passed', () => {
      const previousState: CurrentImageState = {
        ...initialState,
        activeMeasurementPoints: [{ x: 1, y: 1 } as Point],
        calibrationLinePoints: [{ x: 2, y: 2 } as Point],
      };
      const newState = currentImageReducer(previousState, setCalibrationLinePoints(null));
      expect(newState.calibrationLinePoints).toBeNull();
      expect(newState.activeMeasurementPoints).toBeNull();
    });
  });
});

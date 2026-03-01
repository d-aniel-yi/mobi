import { Measurement, MeasurementCreate } from '@app-types/measurement';
import { calculateAngle, calculateDistance, calculatePolygonArea } from '@core/utils/geometry';

// Define a type for the standard point-based input
export type PointBasedMeasurementInput = Pick<Measurement | MeasurementCreate, 'points' | 'measurement_type'> & {
  value?: number; // Make value optional
  unit?: string; // Make unit optional
};

/**
 * Recalculates the value (e.g., distance, angle, area, diameter) of a measurement based on its points 
 * and applies calibration if available.
 * @param measurementInput The measurement object (or data for a new one).
 * @param calibration The current calibration settings (or null).
 * @returns An object containing the calculated value and unit.
 */
export const recalculateMeasurementValue = (measurementInput: PointBasedMeasurementInput, calibration: {
  pixelsPerUnit: number;
  unit: string;
} | null): {
  value: number;
  unit: string;
} => {
  // If the type is 'interval_region', the value is pre-calculated by the backend.
  // Return it directly without any recalculation or calibration adjustment.
  if (measurementInput.measurement_type === 'interval_region') {
    return {
      value: measurementInput.value ?? 0,
      unit: measurementInput.unit ?? 'N/A',
    };
  }

  let calcValue = 0;
  let calcUnit = 'px'; // Will be overridden if a specific calculation occurs or by type defaults
  const measurementType = measurementInput.measurement_type; // Used for precision

  const points = measurementInput.points;
  const type = measurementInput.measurement_type;

  let specificCalculationDone = false;

  if (points && points.length > 0) {
    if (type === 'path' || type === 'edge_path') {
      if (points.length >= 2) {
        calcValue = 0;
        for (let i = 0; i < points.length - 1; i++) {
          calcValue += calculateDistance(points[i], points[i + 1]);
        }
        specificCalculationDone = true;
      }
      calcUnit = 'px'; // Base unit for path
    } else if (type === 'distance') {
      if (points.length >= 2) {
        calcValue = calculateDistance(points[0], points[1]);
        specificCalculationDone = true;
      }
      calcUnit = 'px'; // Base unit for distance
    } else if (type === 'angle') {
      if (points.length === 3) {
        calcValue = calculateAngle(points[0], points[1], points[2]);
        specificCalculationDone = true;
      }
      calcUnit = '°'; // Unit for angle, regardless of sufficient points for now
    } else if (type === 'polygon' || type === 'area') {
      if (points.length >= 3) {
        calcValue = calculatePolygonArea(points);
        specificCalculationDone = true;
      }
      calcUnit = 'px²'; // Base unit for area types
    } else if (type === 'rectangle') { // Uses polygon area logic
      if (points.length === 4) {
        calcValue = calculatePolygonArea(points);
        specificCalculationDone = true;
      }
      calcUnit = 'px²'; // Base unit for rectangle area
    } else if (type === 'diameter') {
      if (points.length >= 2) { // Requires 2 points (center and point on circumference)
        calcValue = calculateDistance(points[0], points[1]) * 2;
        specificCalculationDone = true;
      }
      // If only 1 point, calcValue remains 0 (default)
      calcUnit = 'px'; // Base unit for diameter
    }
  }

  // Handle cases: no points, OR points existed but were insufficient for a specific calculation,
  // OR it's an angle and we might use a fallback value.
  if (!specificCalculationDone) {
    // If an angle measurement has a value provided directly in the input,
    // and we couldn't calculate from points (either no points or insufficient points), use this fallback.
    if (type === 'angle' && 'value' in measurementInput && typeof measurementInput.value === 'number' && !isNaN(measurementInput.value)) {
      calcValue = measurementInput.value;
      calcUnit = measurementInput.unit || '°'; // Use provided unit or default to '°'
    } else {
      // For all other cases where a specific calculation wasn't done (no points or insufficient points),
      // ensure calcValue is 0 and set default unit based on type.
      calcValue = 0;
      if (type === 'angle') {
        calcUnit = '°';
      } else if (type === 'area' || type === 'polygon' || type === 'rectangle') {
        calcUnit = 'px²';
      } else { // Covers 'distance', 'path', 'diameter'
        calcUnit = 'px';
      }
    }
  }

  // Apply calibration scaling if calibration is available and type is not angle
  if (calibration && calibration.pixelsPerUnit > 0 && type !== 'angle') {
    if (type === 'distance' || type === 'path' || type === 'edge_path' || type === 'diameter') {
      calcValue /= calibration.pixelsPerUnit;
      calcUnit = calibration.unit;
    } else if (type === 'polygon' || type === 'area' || type === 'rectangle') {
      calcValue /= (calibration.pixelsPerUnit * calibration.pixelsPerUnit); // Area scales by square of pixelsPerUnit
      calcUnit = `${calibration.unit}²`;
    }
    // Other types that might need scaling would be handled here.
  }

  // Adjust precision based on original measurementType
  const precision = measurementType === 'angle' ? 1 : (calcUnit === 'px' || calcUnit === 'px²' ? 0 : 2);
  return {
    value: parseFloat(calcValue.toFixed(precision)),
    unit: calcUnit
  };
};
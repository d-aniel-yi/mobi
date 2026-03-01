import { Measurement } from '@app-types/measurement';

/**
 * Gets the display label for a measurement, using label class name if available
 */
export const getDisplayLabel = (measurement: Measurement): string => {
  // If measurement has a label class, try to format with class name
  if (measurement.label_class && measurement.measurement_type === 'rectangle') {
    // Extract the number from the original label (e.g., "rect-3" -> "3")
    const labelMatch = measurement.label?.match(/-(\d+)$/);
    const number = labelMatch ? labelMatch[1] : '1';
    return `${measurement.label_class.name}-${number}`;
  }
  // Fallback to original label
  return measurement.label || '';
};
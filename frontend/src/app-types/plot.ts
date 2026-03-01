export interface IntensityDataPoint {
  distance: number; // X-axis value (e.g., in pixels or calibrated units)
  intensity: number; // For intensity, this is intensity; for gradient, this is gradient value
}

export interface IntensityProfileResponse {
  profile: IntensityDataPoint[];
  gradient_profile?: IntensityDataPoint[]; // New field
  x_axis_unit?: string;  // e.g., "px", "mm", "µm"
  y_axis_label?: string; // Should match the Pydantic model default: "Grayscale Intensity"
  original_start_x?: number; // X-value of the original start point
  original_end_x?: number;   // X-value of the original end point
} 

// New interfaces for Contour Plot
export interface ContourDataPoint {
  x: number;
  y: number;
}

export interface ContourProfileResponse {
  profile: ContourDataPoint[];
  x_axis_unit?: string;
  y_axis_unit?: string;
}
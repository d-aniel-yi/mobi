/**
 * Image-related type definitions
 */

export interface ImageMetadata {
  id: string;
  name?: string;
  filename: string;
  original_filename?: string;
  path: string; // Server-relative URL path (/uploads/...)
  relative_path?: string; // Original relative path within upload
  thumbnail_path?: string | null; // NEW: Server-relative URL path for the thumbnail
  url?: string; // Full URL if available
  width?: number;
  height?: number;
  size?: number;
  file_size: number; // For backward compatibility
  mime_type: string;
  created_at: string;
  updated_at?: string;
  current_rotation_angle: number;

  // Scale information
  scale_pixels?: number | null;
  scale_real_world_value?: number | null;
  scale_unit?: string | null;

  // Folder sharing properties
  thumbnail_url?: string; // Potentially deprecated by thumbnail_path?
  full_url?: string;
  upload_date?: string;
  user_id?: string; // Owner of the image
  is_owned?: boolean; // Whether the current user owns this image
  is_shared_by_me?: boolean; // Whether the current user has shared this image with others
}

// Basic geometric types
export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

// Represents a 2D delta or offset
export interface DragDelta {
  dx: number;
  dy: number;
}

// Deprecated? Check usage
export interface ImageDimensions {
  width: number;
  height: number;
}

// Canvas-related types
export interface CanvasSettings {
  zoom: number;
  panOffset: Point;
}
export interface ImageData {
  image: HTMLImageElement | null;
  dimensions: ImageDimensions;
}

// Add folder measurement interfaces
export interface FolderMeasurementsRequest {
  image_ids: string[];
}
export interface FolderMeasurementRow {
  imageId: string;
  imageName: string;
  [measurementName: string]: string | number | undefined; // Measurement values by column name
}
export interface FolderMeasurementSummary {
  [measurementName: string]: {
    mean?: number;
    median?: number;
    stdDev?: number;
    min?: number;
    max?: number;
    count?: number;
  };
}
export interface FolderMeasurementData {
  columns: string[]; // Array of measurement names (column headers, excluding Image Name)
  rows: FolderMeasurementRow[];
  summary: FolderMeasurementSummary;
  column_units?: Record<string, string>; // Map column names to their units
}
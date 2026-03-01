/**
 * Measurement-related type definitions
 */

import { Point } from '@app-types/image';
export type MeasurementType = 'distance' | 'line' | 'area' | 'angle' | 'count' | 'path' | 'polygon' | 'diameter' | 'calibrate' | 'edge_path' | 'interval_region' | 'rectangle' | 'edge_polygon';

// Base structure for measurements
export interface MeasurementBase {
  measurement_type: MeasurementType; // Changed from string
  points: Point[];
  value: number; // Measurement value
  unit: string;
  label?: string | null; // Optional user-defined label that can be null
  color: string; // Color for rendering
  radius?: number; // Add optional radius for diameter type
  notes?: string; // Optional user notes
  is_hidden?: boolean; // Optional visibility flag
  
  // --- Enhanced Label Properties ---
  labelOffset?: Point; // Optional user-defined offset from default anchor point
  isLabelCustomPositioned?: boolean; // Whether the label has been manually positioned
  isLabelVisible?: boolean; // Whether this specific label is visible (default: true)
  // --- End Enhanced Label Properties ---

  // --- Optional Graph Search (Live Wire) Refinement Parameters ---
  graph_gaussian_sigma?: number; // Sigma for Gaussian blur before edge detection
  graph_snap_radius_percent?: number; // Snap radius as % of min image dim (0=disable)
  graph_edge_method?: 'sobel' | 'canny' | 'laplacian'; // Edge detection method
  graph_canny_threshold1?: number; // Lower threshold for Canny (if method is 'canny')
  graph_canny_threshold2?: number; // Upper threshold for Canny (if method is 'canny')
  graph_enable_denoise?: boolean; // Apply adaptive denoising before edge detection
  graph_denoise_strength?: number; // Strength factor for denoising (if enabled)
  graph_base_cost?: number; // Base cost per step to penalize path length (higher = shorter paths)
  // --- End Optional Parameters ---
  
  // Tool-specific parameters
  tool_parameters?: Record<string, any>;
}

// Label Class interface (matches backend schema)
export interface LabelClass {
  id: string;
  name: string;
  color: string;
}

// Measurement structure as stored in the backend/redux state
export interface Measurement extends MeasurementBase {
  id: string; // Unique identifier assigned by backend
  image_id: string; // ID of the image it belongs to
  user_id: string; // ID of the user who created it
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
  // radius is inherited from MeasurementBase
  control_points?: Point[] | null; // Add control_points if received from backend for edge_path
  tool_mode?: 'standard' | 'edge_path' | string | null; // <<< ADDED tool_mode
  figure_metadata?: Record<string, any> | null; // Added for interval_region source tracking
  label_class_id?: string | null; // ID of the associated label class
  label_class?: LabelClass | null; // Full label class object from backend
}
export interface Calibration {
  pixelsPerUnit: number;
  unit: string;
  referenceValue?: number;
  referencePoints?: Point[];
}
export interface MeasurementSettings {
  defaultUnit: string;
  defaultColor: string;
  showLabels: boolean;
  calibration: Calibration | null;
}

// Rendering config for measurements
export interface MeasurementRenderConfig {
  strokeWidth: number;
  labelFontSize: number;
  selectedColor: string;
  activeColor: string;
}

// Structure for creating a new measurement (sent to backend)
export interface MeasurementCreate extends Omit<MeasurementBase, 'id' | 'value' | 'unit' | 'measurement_type'> {
  image_id: string;
  measurement_type: MeasurementType; // Changed from string
  color: string; // Ensure color is required
  value: number; // Value should be required on create (calculated by frontend)
  unit: string; // Unit should be required on create (calculated by frontend)
  figure_metadata?: Record<string, any>; // Added to match backend for interval region
  label_class_id?: string; // Optional label class ID for labeling functionality

  // --- Optional Grayscale Refinement Parameters (for EDGE_PATH) ---
  refine_search_dist?: number;
  refine_samples?: number;
  refine_avg_samples?: number;
  refine_smoothing_sigma?: number;
  refine_min_gradient?: number;
  // --- End Optional Parameters ---
}

// Structure for updating an existing measurement (sent to backend)
// It needs image_id from MeasurementBase, but other fields are optional
export interface MeasurementUpdate extends Partial<Omit<Measurement, 'id' | 'created_at' | 'owner_id'>> {
  // Allows updating parts of a measurement, ID is usually route param
  // image_id should be allowed here for updates, especially batch ones
}

// SelectedPointInfo was overloaded for multiple purposes, causing ambiguity
// Deprecate this interface in favor of more specific selection types
export interface SelectedPointInfo {
  measurementId: string;
  pointIndex?: number;
  offsetX: number;
  offsetY: number;
  isFigureSelection?: boolean;
  isLineSegment?: boolean;
  segmentIndex?: number;
  isPolygonInterior?: boolean;
  // Fields for resize handle interaction
  handleType?: string; // e.g., 'topLeft', 'topCenter', etc.
  interactionType?: 'resizeHandle' | 'point' | 'figure'; // To distinguish handle clicks
}

// New selection type system - more explicit and type-safe
export type SelectionType = 'point' | 'figure' | 'box' | 'none' | 'multi-drag' | 'label' | 'resizeHandle';

// Base interface for all selection types
export interface BaseSelection {
  type: SelectionType;
}

// Point selection: selecting a specific vertex/point of a measurement
export interface PointSelection extends BaseSelection {
  type: 'point';
  measurementId: string;
  pointIndex: number; // Always required for point selection
  offsetX: number;
  offsetY: number;
  initialMeasurement: Measurement;
  dragStartCoords: Point;
}

// Figure selection: selecting a entire measurement (line, polygon, etc)
export interface FigureSelection extends BaseSelection {
  type: 'figure';
  measurementId: string;
  offsetX: number;
  offsetY: number;
  segmentIndex?: number; // Which segment was clicked (if applicable)
  isPolygonInterior?: boolean; // Whether click was inside polygon
  initialMeasurement: Measurement;
  dragStartCoords: Point;
}

// Box selection: selecting multiple measurements with a box
export interface BoxSelection extends BaseSelection {
  type: 'box';
  start: Point;
  end: Point;
}

// No selection
export interface NoSelection extends BaseSelection {
  type: 'none';
}

// Multi-drag selection: dragging multiple selected measurements
export interface MultiDragSelection extends BaseSelection {
  type: 'multi-drag';
  startMousePos: Point; // Where the mouse was when multi-drag started
  initialPositions: Map<string, Point[]>; // Initial points of all selected measurements
}

// Label selection: selecting and moving a measurement label
export interface LabelSelection extends BaseSelection {
  type: 'label';
  measurementId: string;
  offsetX: number;
  offsetY: number;
  initialMeasurement: Measurement;
  dragStartCoords: Point;
  initialLabelOffset?: Point; // The starting label offset before the drag
}

// --- BEGIN NEW SELECTION TYPE FOR RESIZE HANDLE ---
export type RectangleHandleType = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft' | 'topCenter' | 'rightCenter' | 'bottomCenter' | 'leftCenter';

export interface ResizeHandleSelection extends BaseSelection {
  type: 'resizeHandle';
  measurementId: string;
  handleType: RectangleHandleType;
  initialMeasurement: Measurement; // Store the state of measurement at drag start
  dragStartCoords: Point; // Mouse position where drag started
  // Optionally, store initial rectangle bounds or the specific handle's starting canvas coordinates
  // initialHandleCanvasCoords?: Point;
}
// --- END NEW SELECTION TYPE FOR RESIZE HANDLE ---

// Union type that can represent any selection state
export type Selection = PointSelection | FigureSelection | BoxSelection | NoSelection | MultiDragSelection | LabelSelection | ResizeHandleSelection;

// Type specifically for rendering (includes necessary fields for both temp and saved measurements)
export interface RenderableMeasurementData {
  id: string; // Can be 'temp-measurement' for active drawing
  image_id: string;
  measurement_type: MeasurementType; // Changed from string
  points: Point[];
  value?: number | null; // Make optional/nullable as it might not exist for temp
  unit?: string | null; // Make optional/nullable
  label?: string | null;
  color: string;
  radius?: number | null;
  control_points?: Point[] | null;
  tool_mode?: 'standard' | 'edge_path' | string | null; // <<< ADD tool_mode here
  figure_metadata?: Record<string, any> | null; // Added to allow figure_metadata
  
  // --- Enhanced Label Properties ---
  labelOffset?: Point; // Optional user-defined offset from default anchor point
  isLabelCustomPositioned?: boolean; // Whether the label has been manually positioned
  isLabelVisible?: boolean; // Whether this specific label is visible (default: true)
  // --- End Enhanced Label Properties ---
  hideLabelDuringPlacement?: boolean; // Added to hide label during active drawing phase
}

// MeasurementClipboard type here
export interface MeasurementClipboard {
  measurements: Measurement[]; // The actual data copied
  referencePoint: Point; // e.g., centroid of the original selection's bounding box
  copyOffset: Point; // Offset from mouse cursor to referencePoint at time of copy
}

// Add batch update/delete interfaces
export interface MeasurementBatchUpdateItem {
  measurementId: string;
  data: Partial<MeasurementUpdate>;
}
export interface MeasurementBatchUpdateRequest {
  updates: MeasurementBatchUpdateItem[];
}
export interface MeasurementBatchUpdateResponse {
  updated_measurements: Measurement[];
  errors: {
    [key: string]: string;
  };
}
export interface MeasurementBatchDeleteRequest {
  measurement_ids: string[];
}
export interface MeasurementBatchDeleteResponse {
  deleted_ids: string[];
  deleted_count: number;
  errors: {
    [key: string]: string;
  };
  detail: string;
}

// For single measurement delete, to include all affected IDs
export interface MeasurementDeleteResponse {
  deleted_ids: string[];
  message: string;
}

// --- Interval Calculation Schemas ---
export interface IntervalCalculationRequest {
  measurement_ids: string[]; // Changed from measurement_id: string
  direction: 'horizontal' | 'vertical'; // Added direction
  interval_value: number; // Added interval_value
  label_prefix?: string; // Added optional label_prefix
  // num_intervals: number; // Removed num_intervals (if not used)
  // method: string = 'equal_length'; // Removed method (if not used)
}
export interface IntervalCalculationResponse {
  measurements: Measurement[];
}

export interface FigureProps<T extends Measurement = Measurement> {
  // ... existing code ...
}
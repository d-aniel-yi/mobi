// Corresponds to backend/app/schemas/feature_recognition.py

/**
 * Parameters for template matching.
 */
export interface TemplateMatchParams {
  template_id: string; // UUID as string
  matching_threshold?: number; // Optional, defaults to 0.8 on backend
  create_segmentations?: boolean; // Optional, defaults to false on backend
  create_rectangles?: boolean; // Optional, defaults to true on backend
}

/**
 * Payload for requesting a template matching task.
 */
export interface RecognizeWithTemplateTaskRequest {
  target_image_id?: string | null; // UUID as string
  target_folder_path?: string | null;
  template_match_params: TemplateMatchParams;
} 
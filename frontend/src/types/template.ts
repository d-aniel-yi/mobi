/**
 * Represents the payload for creating a new image template.
 */
export interface TemplateCreatePayload {
  name: string;
  source_image_id: string; // UUID as string
  template_roi_x: number;
  template_roi_y: number;
  template_roi_width: number;
  template_roi_height: number;
  description?: string;
}

/**
 * Represents an image template object as returned by the API.
 */
export interface Template extends TemplateCreatePayload {
  id: string; // UUID as string
  user_id: string; // UUID as string
  created_at: string; // ISO datetime string
  template_data_base64?: string; // Added for template image preview
} 
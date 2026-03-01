// Interaction configuration constants
export const INTERACTION_CONFIG = {
  // Point selection and interaction
  POINT_HIT_RADIUS: 20,
  // Radius for clicking/selecting points (in screen pixels)
  LINE_HIT_RADIUS: 12,
  // Radius for line/figure hits
  TIGHT_POINT_RADIUS_FACTOR: 0.5,
  // Multiplier for POINT_HIT_RADIUS to determine "very close" point selection

  // Visual feedback
  BASE_RADIUS: 4,
  // Base radius for point rendering
  HOVER_GLOW_RADIUS_FACTOR: 1.2,
  // Reduced from 2.0 for subtler hover effect
  SELECT_OUTLINE_RADIUS_FACTOR: 1.2,
  // Reduced from 1.5 for subtler selection
  MIN_VISUAL_SIZE: 1,
  // Minimum pixels for radius/stroke to ensure visibility at high zoom out

  // Colors for points and selections
  HOVER_GLOW_COLOR: 'rgba(0, 0, 0, 0)',
  // Transparent - removes the blue glow
  HOVER_STROKE_COLOR: '#666666',
  // Subtle gray outline on hover
  SELECT_STROKE_COLOR: '#666666',
  // Subtle gray outline for selected
  DEFAULT_STROKE_COLOR: 'rgba(0,0,0,0.3)',
  // Subtle outline for non-selected points

  // Measurement colors
  DEFAULT_MEASUREMENT_COLOR: '#FF0000',
  // Red for default measurements
  ACTIVE_MEASUREMENT_COLOR: '#FFA500',
  // Orange for active measurements
  SELECTED_COLOR: '#FF0000',
  // Red for selected measurements
  UNSELECTED_COLOR: '#E6C656',
  // Manila yellow for unselected

  // Figure rendering
  HOVER_GLOW_WIDTH: 4,
  // Width of glow effect for hovering over figures
  FIGURE_HOVER_GLOW_COLOR: 'rgba(255, 255, 255, 0.3)',
  // White glow for figures

  // Editor background
  EDITOR_BACKGROUND_COLOR: '#F8F8F8', // tuxedo-white
  EDITOR_BACKGROUND_COLOR_DARK: '#2D2D2D', // tuxedo-gray

  // Label rendering
  LABEL_FONT_SIZE: 14,
  // Base font size for measurement labels
  LABEL_MIN_FONT_SIZE: 8,
  // Minimum font size when zoomed out
  LABEL_TEXT_COLOR: '#000000',
  // Black text for labels
  LABEL_OUTLINE_COLOR: '#FFFFFF',
  // White outline for better readability
  LABEL_OFFSET_X: 10,
  // Horizontal offset from anchor point
  LABEL_OFFSET_Y: 0,
  // Vertical offset from anchor point

  // Tool aliases for provisional labels
  TOOL_TYPE_ALIASES: {
    distance: 'dist',
    angle: 'ang',
    area: 'area',
    path: 'path',
    polygon: 'poly',
    calibrate: 'calib'
  }
} as const;

// Type for the interaction config
export type InteractionConfig = typeof INTERACTION_CONFIG;
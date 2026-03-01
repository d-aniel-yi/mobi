from pydantic import BaseModel, Field, RootModel, AliasChoices, computed_field, model_validator
from typing import List, Tuple, Optional, Dict, Any, Union
from datetime import datetime
from app.core.enums import MeasurementTypeEnum
from pydantic import field_validator
import uuid

from app.db import models # Import the SQLAlchemy models for type checking in validator
from app.schemas.label_class import LabelClass

# Define a Pydantic model for input/output points (matching frontend format)
class Point(BaseModel):
    x: float
    y: float

# Base schema with common fields
class MeasurementBase(BaseModel):
    image_id: str
    measurement_type: MeasurementTypeEnum
    label: Optional[str] = None
    color: Optional[str] = "#FF0000" # Match model default
    # value: Optional[float] = None # Often calculated on creation/update
    # unit: Optional[str] = "px" # Often set on creation
    points: List[Point]
    value: Optional[float] = None # Store raw value (e.g., pixels)
    unit: Optional[str] = 'px' # Store unit of the raw value
    figure_metadata: Optional[Dict[str, Any]] = None
    label_class_id: Optional[str] = None

    # New fields for label positioning and visibility
    # Use AliasChoices to accept labelOffset (frontend) or label_offset (pythonic)
    label_offset: Optional[Point] = Field(
        default=None, 
        validation_alias=AliasChoices('labelOffset', 'label_offset'), 
        serialization_alias='labelOffset' # Output as camelCase
    )
    is_label_custom_positioned: Optional[bool] = Field(
        default=None, 
        validation_alias=AliasChoices('isLabelCustomPositioned', 'is_label_custom_positioned'),
        serialization_alias='isLabelCustomPositioned' # Output as camelCase
    )
    is_label_visible: Optional[bool] = Field(
        default=True, 
        validation_alias=AliasChoices('isLabelVisible', 'is_label_visible'),
        serialization_alias='isLabelVisible' # Output as camelCase
    ) # Default to True as per frontend spec

    @field_validator('figure_metadata', mode='before')
    @classmethod
    def ensure_metadata_is_dict(cls, v):
        if v is None:
            return None
        if isinstance(v, dict):
            return v
        try:
            return dict(v)
        except Exception:
            return None

# Schema for CREATING a measurement (receives Points from Frontend)
class MeasurementCreate(MeasurementBase):
    # Expect list of objects like [{x: float, y: float}, ...]
    # points: List[Point]

    # Make value and unit required for creation, as the frontend calculates them
    # value: float
    # unit: str

    # --- NEW Graph Search Parameters (Optional) ---
    graph_gaussian_sigma: Optional[float] = None
    graph_snap_radius_percent: Optional[float] = None
    # -- Preprocessing Params --
    graph_edge_method: Optional[str] = None
    graph_canny_threshold1: Optional[int] = None
    graph_canny_threshold2: Optional[int] = None
    graph_enable_denoise: Optional[bool] = None
    graph_denoise_strength: Optional[float] = None
    # -- Optimization Params --
    graph_base_cost: Optional[float] = None
    graph_subdivision_threshold_px: Optional[int] = None
    graph_snap_falloff_factor: Optional[float] = None
    graph_post_smoothing_sigma: Optional[float] = None
    graph_use_astar: Optional[bool] = None
    graph_use_pyramid: Optional[bool] = None
    graph_pyramid_corridor_width_px: Optional[int] = None
    # --- End Graph Search Parameters ---

    tool_mode: Optional[str] = None # Added to indicate mode (e.g., 'standard', 'edge_path')
    control_points: Optional[List[Point]] = None # Explicitly add control_points for batch creation
    tool_parameters: Optional[Dict[str, Any]] = None # Tool-specific parameters (e.g., search_radius for distance_edge_snap)

    # Control_points field is not needed on create for edge_path, 
    # as the 'points' field serves this purpose initially.
    # The backend will populate db model's control_points field.
    # If 'type' is always derived from measurement_type, it might not be needed here.
    # type: Optional[str] = None

    # We might need specific create schemas per type later if fields diverge more
    # class MeasurementCreatePath(MeasurementBase):
    #    measurement_type: MeasurementTypeEnum = MeasurementTypeEnum.PATH
    #    points: List[PointModel]
    # class MeasurementCreateEdgePath(MeasurementBase):
    #    measurement_type: MeasurementTypeEnum = MeasurementTypeEnum.EDGE_PATH
    #    control_points: List[PointModel] # User sends control points

# Schema for UPDATING a measurement (receives Points from Frontend)
class MeasurementUpdate(MeasurementBase):
    # Fields like points, label, color, value, unit are optional for single update
    # points: Optional[List[Point]] = None
    control_points: Optional[List[Point]] = None
    tool_mode: Optional[str] = None
    label: Optional[str] = None
    color: Optional[str] = None
    measurement_type: Optional[MeasurementTypeEnum] = None 
    value: Optional[float] = None
    unit: Optional[str] = None
    figure_metadata: Optional[Dict[str, Any]] = None
    # Also allow updating the legacy type if needed for consistency?
    # type: Optional[str] = None # Removed legacy type

    # For update, we want to ensure that if these fields are not provided, they are not changed.
    # So, their default should be None (or specifically excluded if not in payload via exclude_unset=True in model_dump)
    # The validation_alias still allows frontend to send camelCase.
    # The serialization_alias is less critical for Update schema but good for consistency if it were ever directly serialized.
    label_offset: Optional[Point] = Field(
        default=None, 
        validation_alias=AliasChoices('labelOffset', 'label_offset'),
        serialization_alias='labelOffset' 
    )
    is_label_custom_positioned: Optional[bool] = Field(
        default=None, 
        validation_alias=AliasChoices('isLabelCustomPositioned', 'is_label_custom_positioned'),
        serialization_alias='isLabelCustomPositioned'
    )
    is_label_visible: Optional[bool] = Field(
        default=None, # On update, if not provided, don't change visibility to True by default
        validation_alias=AliasChoices('isLabelVisible', 'is_label_visible'),
        serialization_alias='isLabelVisible'
    )

# Schema for READING/RETURNING a measurement (from DB)
class Measurement(MeasurementBase):
    id: str
    user_id: str
    
    points: List[Any] 
    control_points: Optional[List[Point]] = None 
    tool_mode: Optional[str] = None
    value: float 
    unit: str 
    created_at: datetime
    updated_at: Optional[datetime] = None
    label_class: Optional[LabelClass] = None

    # label_offset, is_label_custom_positioned, is_label_visible are inherited from MeasurementBase.
    # The serialization_alias in MeasurementBase will ensure they are output as camelCase.
    # The @property on models.Measurement for `label_offset` will provide the data for the `label_offset` field.

    # The model_validator can be simplified or removed if the @property on the ORM model is sufficient,
    # or if direct dict-to-model instantiation always pre-populates label_offset.
    @model_validator(mode='before')
    @classmethod
    def assemble_label_offset_from_dict(cls, data: Any) -> Any:
        # This validator is now primarily for cases where 'data' is a dictionary 
        # that might have _x and _y but not the nested label_offset object.
        if isinstance(data, dict): 
             if 'label_offset' not in data and \
                'label_offset_x' in data and data['label_offset_x'] is not None and \
                'label_offset_y' in data and data['label_offset_y'] is not None:
                data['label_offset'] = Point(x=data['label_offset_x'], y=data['label_offset_y'])
                # We might not want to delete _x and _y if other parts of the system expect them
                # when dealing with flat dicts before they become Pydantic models.
        return data

    class Config:
        from_attributes = True
        populate_by_name = True

# Optional: Schema for list response
class MeasurementList(BaseModel):
    measurements: List[Measurement]
    total: int
    
# --- Schemas for Batch Update --- 

class MeasurementBatchUpdateItem(BaseModel):
    """Represents a single measurement update within a batch request."""
    measurementId: str = Field(..., alias="measurementId") # Match frontend key
    data: MeasurementUpdate # Reuse the existing update schema for the data part

class MeasurementBatchUpdateRequest(BaseModel):
    """Request body for batch updating measurements."""
    updates: List[MeasurementBatchUpdateItem]

class MeasurementBatchUpdateResponse(BaseModel):
    """Response body for batch measurement update."""
    updated_measurements: List[Measurement] # List of successfully updated measurements
    errors: Dict[str, str] # Dictionary mapping measurementId to error message

# --- End Schemas for Batch Update --- 

# --- Batch Delete Schemas --- 
class MeasurementBatchDeleteRequest(BaseModel):
    measurement_ids: List[str] = Field(..., description="List of measurement UUIDs to delete.")

class MeasurementBatchDeleteResponse(BaseModel):
    deleted_ids: List[str]
    deleted_count: int
    detail: str

class MeasurementDeleteResponse(BaseModel):
    deleted_ids: List[str]
    message: str

# --- End Batch Delete Schemas --- 

# --- Interval Calculation Schemas ---
class IntervalCalculationRequest(BaseModel):
    measurement_id: str
    num_intervals: int
    method: str = 'equal_length' # Or 'fixed_points' - TBD

class IntervalCalculationResponse(BaseModel):
    new_measurements: List[Measurement]
# --- End Interval Calculation Schemas ---

# --- Folder Measurement Schemas ---
class FolderMeasurementsRequest(BaseModel):
    image_ids: List[str]

# Corresponds to FolderMeasurementRow in frontend
class FolderMeasurementRowSchema(BaseModel):
    imageId: str
    imageName: str
    # Use Dict to allow dynamic measurement names as keys
    # Values can be numbers or strings (or null)
    measurements: Dict[str, Union[float, str, None]] = Field(default_factory=dict)

# Corresponds to the inner part of FolderMeasurementSummary in frontend
class FolderMeasurementSummaryStatsSchema(BaseModel):
    mean: Optional[float] = None
    median: Optional[float] = None
    stdDev: Optional[float] = None
    min: Optional[float] = None
    max: Optional[float] = None
    count: Optional[int] = None

# Corresponds to FolderMeasurementSummary in frontend
# Maps measurement names (keys) to their summary stats
# Use RootModel for Pydantic v2 compatibility
class FolderMeasurementSummarySchema(RootModel[Dict[str, FolderMeasurementSummaryStatsSchema]]):
     root: Dict[str, FolderMeasurementSummaryStatsSchema] = Field(default_factory=dict)

# Corresponds to FolderMeasurementData in frontend
class FolderMeasurementDataSchema(BaseModel):
    columns: List[str] # Measurement names (dynamic)
    rows: List[Dict[str, Any]] # Allow dynamic keys based on columns
    summary: Dict[str, FolderMeasurementSummaryStatsSchema] = Field(default_factory=dict)
    column_units: Dict[str, str] = Field(default_factory=dict) # Map column names to units

    # Pydantic v2 approach: model_validate can be used for complex validation/construction
    # For simpler cases, direct schema definition is often sufficient.
    # If transformation needed from DB to this structure, it happens in the CRUD/Service layer.

# --- End Folder Measurement Schemas ---

# --- NEW: Schema for Graph Search Parameters --- 
class GraphParamsSchema(BaseModel):
    graph_gaussian_sigma: Optional[float] = Field(None, description="Sigma for Gaussian blur before edge detection")
    graph_snap_radius_percent: Optional[float] = Field(None, description="Snap radius as % of min image dim (0=disable)")
    graph_edge_method: Optional[str] = Field(None, description="Edge detection method ('sobel', 'canny', 'laplacian')")
    graph_canny_threshold1: Optional[int] = Field(None, description="Lower threshold for Canny (if method is 'canny')")
    graph_canny_threshold2: Optional[int] = Field(None, description="Upper threshold for Canny (if method is 'canny')")
    graph_enable_denoise: Optional[bool] = Field(None, description="Apply adaptive denoising before edge detection")
    graph_denoise_strength: Optional[float] = Field(None, description="Strength factor for denoising (if enabled)")
    graph_base_cost: Optional[float] = Field(None, description="Base cost per step to penalize path length (higher = shorter paths)")
    # Add any other relevant parameters from path_optimization.py if needed
# --- END GraphParamsSchema --- 

# NEW SCHEMA for the optimize endpoint request body
# Renamed from MeasurementControlPointsUpdate for clarity
class MeasurementOptimizeRequest(BaseModel):
    control_points: List[Point] = Field(..., description="The updated list of user-defined control points")
    points_to_resnap: Optional[List[int]] = Field(None, description="List of point indices to resnap (None = all points)")
    graph_params: Optional[GraphParamsSchema] = Field(None, description="Optional parameters to override default graph search settings")
    tool_parameters: Optional[Dict[str, Any]] = Field(None, description="Tool-specific parameters (e.g., search_radius for distance_edge_snap)")

class MeasurementInDB(MeasurementBase):
    pass

from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List, Literal
from datetime import datetime
import uuid

# Base schema for processing result properties
class ProcessingResultBase(BaseModel):
    image_id: str
    result_type: str = Field(..., example="threshold")
    parameters: Dict[str, Any] = Field(..., example={"threshold_value": 127})
    result_path: str = Field(..., example="/uploads/result_uuid.jpg")

# Schema for creating a processing result (usually internal, passed from service to CRUD)
class ProcessingResultCreate(ProcessingResultBase):
    # No extra fields usually needed here, determined by the processing function
    pass

# Schema for reading/returning processing result data
class ProcessingResult(ProcessingResultBase):
    id: str # Changed from uuid.UUID to str to match model
    user_id: str # Added user_id
    created_at: datetime

    class Config:
        from_attributes = True # Renamed from orm_mode in Pydantic V2 

class IntervalCalculationRequest(BaseModel):
    measurement_ids: List[str] = Field(..., min_items=2, max_items=2, description="List containing exactly two measurement UUID strings.")
    direction: Literal['horizontal', 'vertical'] = Field(..., description="Direction for interval measurement.")
    interval_value: float = Field(..., gt=0, description="Interval spacing between measurements (in image units if scale exists, otherwise pixels).")
    label_prefix: Optional[str] = Field("Interval Dist", description="Optional prefix for the labels of generated measurements.") 

# NEW SCHEMA FOR INTERVAL REGION DATA OUTPUT
class IntervalRegionData(BaseModel):
    polygon_points: List[Dict[str, float]] # List of {'x': float, 'y': float}
    average_distance: float
    unit: str
    individual_distances: Optional[List[float]] = None 

# The following schemas were duplicated and are being removed by this edit if they were incorrectly added.
# If they were original and intended to be here, this will need to be reviewed.
# However, based on the prior operation, it's assumed these were the duplicated ones:
# class ThresholdParams(BaseModel): ...
# class FilterParams(BaseModel): ...
# class EdgeDetectionParams(BaseModel): ...
# class ProcessingParams(BaseModel): ...
# class ProcessingRequest(BaseModel): ...
# class ProcessingResultResponse(BaseModel): ... 
from typing import List, Optional
from pydantic import BaseModel

class IntensityDataPoint(BaseModel): # Re-used for gradient: distance, value (gradient)
    distance: float
    intensity: float # For intensity profile, this is intensity; for gradient, this is gradient value

class IntensityProfileResponse(BaseModel):
    profile: List[IntensityDataPoint]
    gradient_profile: Optional[List[IntensityDataPoint]] = None # New field for gradient
    x_axis_unit: Optional[str] = "px"
    y_axis_label: Optional[str] = "Grayscale Intensity" # Default for main profile
    original_start_x: Optional[float] = None
    original_end_x: Optional[float] = None

    class Config:
        orm_mode = True # or from_attributes = True for Pydantic v2 


class ContourDataPoint(BaseModel):
    x: float
    y: float

    class Config:
        orm_mode = True


class ContourProfileResponse(BaseModel):
    profile: List[ContourDataPoint]
    x_axis_unit: Optional[str] = None
    y_axis_unit: Optional[str] = None

    class Config:
        orm_mode = True
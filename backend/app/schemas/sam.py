from typing import Tuple, Optional, Literal, Self
from uuid import UUID
from pydantic import BaseModel, model_validator

class SamPromptBase(BaseModel):
    image_id: UUID
    prompt_type: Literal['point', 'box']

class SamPointPromptInternal(SamPromptBase):
    """Internal representation or for discriminated union if preferred."""
    prompt_type: Literal['point'] = 'point'
    point_coords: Tuple[int, int]

class SamBoxPromptInternal(SamPromptBase):
    """Internal representation or for discriminated union if preferred."""
    prompt_type: Literal['box'] = 'box'
    box_coords: Tuple[int, int, int, int] # x_min, y_min, x_max, y_max

class SamPromptCreate(BaseModel):
    """Pydantic model for creating a SAM prompt, supporting either point or box.
    The model_validator ensures that the correct coordinates are provided based on prompt_type.
    """
    image_id: UUID
    prompt_type: Literal['point', 'box']
    point_coords: Optional[Tuple[int, int]] = None
    box_coords: Optional[Tuple[int, int, int, int]] = None
    label_class_id: Optional[str] = None

    @model_validator(mode='after')
    def check_coords_for_prompt_type(self) -> Self:
        prompt_type = self.prompt_type
        point_coords = self.point_coords
        box_coords = self.box_coords

        if prompt_type == 'point':
            if point_coords is None:
                raise ValueError("point_coords must be provided for point prompt type")
            if box_coords is not None:
                raise ValueError("box_coords must not be provided for point prompt type")
        elif prompt_type == 'box':
            if box_coords is None:
                raise ValueError("box_coords must be provided for box prompt type")
            if point_coords is not None:
                raise ValueError("point_coords must not be provided for point prompt type")
            
            if len(box_coords) == 4:
                if not (box_coords[0] < box_coords[2] and box_coords[1] < box_coords[3]):
                    raise ValueError("Invalid box_coords: x_min must be less than x_max and y_min must be less than y_max.")
            else:
                raise ValueError("Invalid box_coords: must contain 4 integer values.")
        # No need for an else here as prompt_type is already validated by Literal
            
        return self

# If using a discriminated union approach in the router, you might define:
# from typing import Union
# SamPromptRequest = Union[SamPointPromptCreate, SamBoxPromptCreate]
# Where SamPointPromptCreate and SamBoxPromptCreate would be structured differently
# (e.g. inherit from a base and have non-optional fields directly).
# However, the SamPromptCreate with a model_validator is a common and effective way
# to handle this kind of conditional validation for incoming JSON. 
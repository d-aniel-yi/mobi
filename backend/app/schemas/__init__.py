# backend/app/schemas/__init__.py

# Import schemas from individual files to make them available
# under the 'schemas' namespace (e.g., schemas.User, schemas.MSOP)

# Corrected imports based on actual file contents

from .token import Token, TokenData

from .user import User, UserCreate # Removed UserUpdate, UserInDB which are not defined
# from .user import UserBase # Defined but not typically needed directly by other modules

from .image import Image, ImageCreate # Removed ImageUpdate, ImageScaleInfo which are not defined
from .image import ImageScaleUpdate, ImageDelete # Added existing relevant schemas
# from .image import ImageBase, ImageRename, ... # Other defined schemas can be added if needed

from .measurement import Measurement, MeasurementCreate, MeasurementUpdate # These exist
from .measurement import Point # Also import Point as it's used in Measurement
# from .measurement import MeasurementBase, MeasurementList, ... # Other defined schemas can be added if needed

# Corrected filename and imports for processing schemas
from .processing import ProcessingResult, ProcessingResultCreate # Removed ProcessingResultUpdate (not defined)
# from .processing import ProcessingResultBase, IntervalCalculationRequest # Other defined schemas

from .msop import MSOP, MSOPCreate, MSOPUpdate, MSOPStep, MSOPStepCreate, MSOPStepUpdate, MSOPListItem # These exist
# from .msop import MSOPBase, MSOPStepBase # Defined but not typically needed directly

# Note: task.py exists but was not imported. Add if needed.
# from .task import Task, TaskCreate, ...

from .notification import Notification, NotificationCreate

# You can optionally define __all__ to control what `from app.schemas import *` imports
# Make sure __all__ only contains names actually imported above.
# __all__ = [
#     "Token", "TokenData",
#     "User", "UserCreate",
#     "Image", "ImageCreate", "ImageScaleUpdate", "ImageDelete",
#     "Measurement", "MeasurementCreate", "MeasurementUpdate", "Point",
#     "ProcessingResult", "ProcessingResultCreate",
#     "MSOP", "MSOPCreate", "MSOPUpdate", "MSOPStep", "MSOPStepCreate", "MSOPStepUpdate",
# ] 
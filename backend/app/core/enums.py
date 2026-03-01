import enum

class UserRole(str, enum.Enum):
    ADMIN = "admin"
    ENGINEER = "engineer"
    OPERATOR = "operator"

class MeasurementTypeEnum(str, enum.Enum):
    PATH = "path"
    EDGE_PATH = "edge_path"
    RECTANGLE = "rectangle"
    POINT = "point"
    ANGLE = "angle"
    DISTANCE = "distance"
    POLYGON = "polygon"
    INTERVAL_REGION = "interval_region"
    # EDGE_POLYGON = "edge_polygon"
    # Add other types as needed 

class TaskStatusEnum(str, enum.Enum):
    DRAFT = "draft"             # Task created but not assigned
    ASSIGNED = "assigned"       # Task assigned to a user
    IN_PROGRESS = "in_progress" # User started working on the task
    PENDING_REVIEW = "pending_review" # User completed the task, waiting for review
    COMPLETED = "completed"     # Task reviewed and approved
    REJECTED = "rejected"       # Task reviewed and rejected (needs rework) 

class NotificationSeverityEnum(str, enum.Enum):
    INFO = "info"
    WARNING = "warning"
    ERROR = "error"

class NotificationTypeEnum(str, enum.Enum):
    PROCESSING_COMPLETE = "PROCESSING_COMPLETE"
    PROCESSING_FAILED = "PROCESSING_FAILED"
    TASK_ASSIGNED = "TASK_ASSIGNED"
    # Add future types as needed 
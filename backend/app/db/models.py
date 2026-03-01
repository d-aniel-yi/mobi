from sqlalchemy import Column, String, Integer, Float, DateTime, ForeignKey, JSON, Boolean, Text, Index
from sqlalchemy.orm import relationship, Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID as PG_UUID, JSONB
import datetime
import uuid
from typing import List, Optional, Dict, Any
import enum
from sqlalchemy.sql import func

from app.db.database import Base
from app.core.enums import MeasurementTypeEnum, UserRole, TaskStatusEnum, NotificationSeverityEnum, NotificationTypeEnum # <--- Import TaskStatusEnum

# Define MeasurementType enum for database consistency if needed elsewhere,
# otherwise, a simple String might suffice.
# Using Enum here for potential future validation/use
# class MeasurementTypeEnum(enum.Enum):
#     PATH = "path"
#     EDGE_PATH = "edge_path"
#     RECTANGLE = "rectangle" # Example of other types
#     POINT = "point"
#     ANGLE = "angle" # Add ANGLE
#     DISTANCE = "distance" # Add DISTANCE (if used as distinct type)
#     POLYGON = "polygon" # Add POLYGON for closed polygon shapes
#     # Add other types as needed

class Image(Base):
    """
    Image model for storing image metadata.
    """
    __tablename__ = "images"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    filename: Mapped[str] = mapped_column(String, nullable=False)
    original_filename: Mapped[str] = mapped_column(String, nullable=False)
    path: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    original_path: Mapped[str | None] = mapped_column(String, nullable=True, unique=True) # Path to the unmodified original
    thumbnail_path: Mapped[str | None] = mapped_column(String, nullable=True, unique=True) # NEW: Path to the thumbnail
    relative_path: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    mime_type: Mapped[str] = mapped_column(String, nullable=False, default="image/jpeg")
    # ADDED: Store original dimensions upon upload
    original_width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    original_height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), onupdate=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    is_deleted: Mapped[bool] = mapped_column(Boolean(), default=False, nullable=False)
    
    # Scale Information
    scale_pixels: Mapped[float | None] = mapped_column(Float, nullable=True)
    scale_real_world_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    scale_unit: Mapped[str | None] = mapped_column(String, nullable=True) # e.g., "mm", "in"
    
    # ADDED: Track total rotation relative to original
    current_rotation_angle: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    
    # Relationships
    owner: Mapped["User"] = relationship(back_populates="images")
    measurements: Mapped[List["Measurement"]] = relationship(back_populates="image", cascade="all, delete-orphan")
    processing_results: Mapped[List["ProcessingResult"]] = relationship(back_populates="image", cascade="all, delete-orphan")
    defined_templates: Mapped[List["ImageTemplate"]] = relationship(back_populates="source_image")
    image_metadata: Mapped[List["ImageMetadata"]] = relationship(back_populates="image", cascade="all, delete-orphan")

class ImageMetadata(Base):
    """
    Model for storing arbitrary key-value metadata for images.
    """
    __tablename__ = "image_metadata"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    image_id: Mapped[str] = mapped_column(String(36), ForeignKey("images.id"), nullable=False, index=True)
    key: Mapped[str] = mapped_column(String, nullable=False, index=True)
    value: Mapped[Dict[str, Any] | List[Any] | str | int | float | bool | None] = mapped_column(JSONB, nullable=True)

    # Relationships
    image: Mapped["Image"] = relationship(back_populates="image_metadata")

class Measurement(Base):
    """
    Measurement model for storing measurements made on images.
    """
    __tablename__ = "measurements"
    
    id: Mapped[str] = mapped_column(String, primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    image_id: Mapped[str] = mapped_column(String, ForeignKey("images.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String, ForeignKey("users.id"), nullable=False, index=True)
    
    # NEW: Foreign key for the label class
    label_class_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("label_classes.id"), nullable=True)

    measurement_type: Mapped[str] = mapped_column(
        String(50), 
        nullable=False, 
        default=MeasurementTypeEnum.PATH 
    )

    points: Mapped[JSON] = mapped_column(JSON, nullable=False)
    control_points: Mapped[JSON | None] = mapped_column(JSON, nullable=True)
    figure_metadata: Mapped[JSON | None] = mapped_column(JSON, nullable=True) # Added for interval polygon metadata

    tool_mode: Mapped[str | None] = mapped_column(String(50), nullable=True)

    # Other existing fields
    value: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String, nullable=False, default="px")
    color: Mapped[str] = mapped_column(String, nullable=False, default="#FF0000")
    label: Mapped[str | None] = mapped_column(String, nullable=True)
    
    # New fields for label positioning
    label_offset_x: Mapped[float | None] = mapped_column(Float, nullable=True)
    label_offset_y: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_label_custom_positioned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default='false')
    is_label_visible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default='true') # Added for label visibility
    
    radius: Mapped[float | None] = mapped_column(Float, nullable=True) # Potentially relevant for point type?
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), onupdate=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
       
    # Relationships
    image: Mapped["Image"] = relationship(back_populates="measurements")
    owner: Mapped["User"] = relationship(back_populates="measurements")
    label_class: Mapped[Optional["LabelClass"]] = relationship(back_populates="measurements")


    @property
    def label_offset(self) -> Optional[Dict[str, float]]: # Pydantic will parse this dict into Point
        if self.label_offset_x is not None and self.label_offset_y is not None:
            return {"x": self.label_offset_x, "y": self.label_offset_y}
        return None

class ProcessingResult(Base):
    """
    Model for storing image processing results.
    """
    __tablename__ = "processing_results"
    
    id: Mapped[str] = mapped_column(String, primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    image_id: Mapped[str] = mapped_column(String, ForeignKey("images.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String, ForeignKey("users.id"), nullable=False, index=True)
    result_type: Mapped[str] = mapped_column(String, nullable=False)  # threshold, filter, edge detection, etc.
    parameters: Mapped[JSON] = mapped_column(JSON, nullable=False)  # Store processing parameters as JSON
    result_path: Mapped[str] = mapped_column(String, nullable=False)  # Path to the processed image
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    
    # Relationships
    image: Mapped["Image"] = relationship(back_populates="processing_results")
    owner: Mapped["User"] = relationship(back_populates="processing_results")

class User(Base):
    """
    User model for authentication.
    """
    __tablename__ = "users"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    username: Mapped[str] = mapped_column(String, unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean(), default=True, nullable=False) # Useful for disabling accounts
    role: Mapped[UserRole] = mapped_column(String(50), nullable=False, default=UserRole.OPERATOR) # ADDED: Role field
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    
    # Relationships: User has many Images, Measurements, ProcessingResults
    images: Mapped[List["Image"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    measurements: Mapped[List["Measurement"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    processing_results: Mapped[List["ProcessingResult"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    msops: Mapped[List["MSOP"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    image_templates: Mapped[List["ImageTemplate"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    notifications: Mapped[List["Notification"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    label_classes: Mapped[List["LabelClass"]] = relationship(back_populates="owner", cascade="all, delete-orphan")


    # Optional: Add relationships if users own other models, e.g.:
    # images = relationship("Image", back_populates="owner") 

# NEW: LabelClass model
class LabelClass(Base):
    """
    Model for storing user-defined label classes for measurements.
    """
    __tablename__ = "label_classes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String, nullable=False, index=True)
    color: Mapped[str] = mapped_column(String, nullable=False, default="#FF0000")
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), onupdate=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)

    # Relationships
    owner: Mapped["User"] = relationship(back_populates="label_classes")
    measurements: Mapped[List["Measurement"]] = relationship(back_populates="label_class")


# Models for mSOP/Wizard Feature

class MSOP(Base):
    __tablename__ = "msops"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String, index=True, nullable=False)
    target_image_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    owner_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), onupdate=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)

    owner: Mapped["User"] = relationship(back_populates="msops")
    steps: Mapped[List["MSOPStep"]] = relationship(back_populates="msop", cascade="all, delete-orphan", order_by="MSOPStep.sequence_order")

class MSOPStep(Base):
    __tablename__ = "msop_steps"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    msop_id: Mapped[str] = mapped_column(String(36), ForeignKey("msops.id"), nullable=False, index=True)
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    measurement_tool_type: Mapped[str] = mapped_column(String, nullable=False)
    custom_label: Mapped[str | None] = mapped_column(String, nullable=True)
    example_visual_aid_path: Mapped[str | None] = mapped_column(String, nullable=True)
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)

    msop: Mapped["MSOP"] = relationship(back_populates="steps")

    # Add unique constraint for sequence_order within an msop
    # __table_args__ = (UniqueConstraint('msop_id', 'sequence_order', name='uq_msop_step_order'),)
    # Note: UniqueConstraint might require Alembic migration later if DB doesn't auto-handle it 

# Add MeasurementTask model after the MSOPStep model (at the end of the file)
class MeasurementTask(Base):
    """
    MeasurementTask model for storing task assignments with mSOPs.
    """
    __tablename__ = "measurement_tasks"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str | None] = mapped_column(String, index=True, nullable=True)  # Optional name (could be auto-generated)
    
    # Foreign keys for relationships
    msop_id: Mapped[str] = mapped_column(String(36), ForeignKey("msops.id"), nullable=False, index=True)
    assignee_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)  
    assigner_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    
    # Folder path - this matches the relative_path format used by images
    folder_path: Mapped[str] = mapped_column(String, nullable=False, index=True)
    
    # Status tracking
    status: Mapped[str] = mapped_column(String(50), nullable=False, default=TaskStatusEnum.ASSIGNED)
    
    # Timestamps
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), onupdate=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    completed_at: Mapped[datetime.datetime | None] = mapped_column(DateTime, nullable=True)
    
    # Optional feedback for rejected tasks
    rejection_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    
    # Relationships - using back_populates instead of backref
    msop: Mapped["MSOP"] = relationship("MSOP")
    assignee: Mapped["User"] = relationship("User", foreign_keys=[assignee_id], back_populates="tasks_assigned")
    assigner: Mapped["User"] = relationship("User", foreign_keys=[assigner_id], back_populates="tasks_created")

# Add relationship attributes to the User model
User.tasks_assigned = relationship("MeasurementTask", foreign_keys="MeasurementTask.assignee_id", back_populates="assignee")
User.tasks_created = relationship("MeasurementTask", foreign_keys="MeasurementTask.assigner_id", back_populates="assigner")

# Add SharedImageAccess model at the end of the file
class SharedImageAccess(Base):
    """
    Stores permissions granting users access to specific images, optionally linked to a task.
    """
    __tablename__ = "shared_image_access"
    
    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    image_id: Mapped[str] = mapped_column(String(36), ForeignKey("images.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True) # User granted access (grantee)
    granted_by_user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True) # User who initiated the share
    task_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("measurement_tasks.id", ondelete="CASCADE"), nullable=True, index=True) # Optional link to a task
    
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)
    
    # Define relationships for potential future use (optional for basic functionality)
    image: Mapped["Image"] = relationship("Image")
    user: Mapped["User"] = relationship("User", foreign_keys=[user_id])
    granted_by: Mapped["User"] = relationship("User", foreign_keys=[granted_by_user_id])
    task: Mapped["MeasurementTask | None"] = relationship("MeasurementTask") # Task relationship is now Optional

    # Add unique constraint? Maybe not needed if task creation logic handles duplicates.
    # __table_args__ = (UniqueConstraint('image_id', 'user_id', 'task_id', name='uq_shared_image_access'),)

# Add back-references to User model (optional, but potentially useful)
# User.image_shares_received = relationship("SharedImageAccess", foreign_keys="SharedImageAccess.user_id", backref="grantee")
# User.image_shares_granted = relationship("SharedImageAccess", foreign_keys="SharedImageAccess.granted_by_user_id", backref="granter")

# Add back-reference to MeasurementTask model (optional)
# MeasurementTask.image_shares = relationship("SharedImageAccess", backref="task", cascade="all, delete-orphan")

class ImageTemplate(Base):
    __tablename__ = "image_templates"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String, nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    source_image_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("images.id", ondelete="SET NULL"), nullable=True, index=True)
    
    template_roi_x: Mapped[int] = mapped_column(Integer, nullable=False)
    template_roi_y: Mapped[int] = mapped_column(Integer, nullable=False)
    template_roi_width: Mapped[int] = mapped_column(Integer, nullable=False)
    template_roi_height: Mapped[int] = mapped_column(Integer, nullable=False)
    template_data_base64: Mapped[str | None] = mapped_column(Text, nullable=True) # Added for storing base64 encoded template image
    
    description: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, 
        default=lambda: datetime.datetime.now(datetime.timezone.utc), 
        nullable=False
    )

    # Relationships
    owner: Mapped["User"] = relationship(back_populates="image_templates")
    source_image: Mapped[Optional["Image"]] = relationship(back_populates="defined_templates")

# Add relationship attributes to User and Image models
User.image_templates = relationship("ImageTemplate", back_populates="owner", cascade="all, delete-orphan")
Image.defined_templates = relationship("ImageTemplate", back_populates="source_image") 

# --------------------
# Notification Model
# --------------------

class Notification(Base):
    """Stores user-facing notifications."""

    __tablename__ = "notifications"

    # Composite index for fast unread queries
    __table_args__ = (
        Index("ix_notifications_user_is_read_created_at", "user_id", "is_read", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, index=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False, index=True)

    message: Mapped[str] = mapped_column(String, nullable=False)
    type: Mapped[str] = mapped_column(String, nullable=False, default=NotificationTypeEnum.PROCESSING_COMPLETE)
    severity: Mapped[str] = mapped_column(String(10), nullable=False, default=NotificationSeverityEnum.INFO)

    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), nullable=False)

    related_entity_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    related_entity_type: Mapped[str | None] = mapped_column(String, nullable=True)

    payload: Mapped[JSON | None] = mapped_column(JSON, nullable=True)

    # Relationship
    user: Mapped["User"] = relationship(back_populates="notifications")

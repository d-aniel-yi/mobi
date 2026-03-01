from sqlalchemy.orm import Session
from sqlalchemy import update as sqlalchemy_update, delete as sqlalchemy_delete # Import delete statement
from ..db import models
import logging
from app.schemas.measurement import (
    MeasurementCreate, 
    MeasurementUpdate, 
    MeasurementTypeEnum,
    MeasurementBatchUpdateItem, # Import new schema
    Measurement, # Import Measurement for return type
    MeasurementDeleteResponse # Import for the new delete response structure
)
from typing import List, Optional, Dict, Any, Set, Tuple
from fastapi import HTTPException, status # Import for exceptions
import sqlalchemy
from sqlalchemy import or_, and_

logger = logging.getLogger(__name__)

def get_measurement(db: Session, measurement_id: str, user_id: str) -> Optional[models.Measurement]:
    """Gets a specific measurement by ID, ensuring it belongs to the user."""
    return db.query(models.Measurement).filter(
        models.Measurement.id == measurement_id, 
        models.Measurement.user_id == user_id
    ).first()

def check_image_access(db: Session, image_id: str, user_id: str) -> Optional[models.Image]:
    """
    Checks if a user has access to an image, either by ownership or sharing.
    Returns the image if accessible, or None if not.
    """
    image_query = (
        db.query(models.Image)
        .outerjoin(
            models.SharedImageAccess,
            models.Image.id == models.SharedImageAccess.image_id
        )
        .filter(models.Image.id == image_id)
        .filter(models.Image.is_deleted == False)
        .filter(
            # User owns the image OR has shared access
            or_(
                models.Image.user_id == user_id,
                and_(
                    models.SharedImageAccess.user_id == user_id,
                    models.SharedImageAccess.image_id == image_id
                )
            )
        )
    )
    return image_query.first()

def get_measurements_for_image(db: Session, image_id: str, user_id: str) -> List[models.Measurement]:
    """Gets all measurements for a specific image accessible to the user."""
    # Check if the user has access to the image
    image = check_image_access(db, image_id, user_id)
    if not image:
        return [] 
        
    # For shared images, return all measurements regardless of creator
    if image.user_id != user_id:
        return db.query(models.Measurement).filter(
            models.Measurement.image_id == image_id
        ).all()
    
    # For owned images, return only user's measurements
    return db.query(models.Measurement).filter(
        models.Measurement.image_id == image_id,
        models.Measurement.user_id == user_id 
    ).all()

def create_measurement(db: Session, measurement_data: Dict[str, Any], user_id: str) -> models.Measurement:
    """Creates a new measurement using provided data dictionary, ensuring correct types."""
    
    image_id = measurement_data.get('image_id')
    if not image_id:
         raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="image_id is required")

    # Verify image accessibility (ownership or shared access)
    image = check_image_access(db, image_id, user_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, 
                           detail=f"Image {image_id} not found or not accessible by user")

    # Prepare data for the model, explicitly handling type conversions
    model_data = {
        "user_id": user_id,
        "image_id": image_id,
        "label": measurement_data.get('label'),
        "color": measurement_data.get('color'),
        "value": measurement_data.get('value', 0.0), # Default value
        "unit": measurement_data.get('unit', 'px'),   # Default unit
        "tool_mode": measurement_data.get('tool_mode'),
        "label_class_id": measurement_data.get('label_class_id'),  # Add label_class_id
        
        # Pass the Enum object directly - SQLAlchemy handles it
        "measurement_type": measurement_data.get('measurement_type'),
        
        # Ensure points and control_points are Python objects (list/dict/None), not JSON strings
        "points": measurement_data.get('points'), 
        "control_points": measurement_data.get('control_points'),
        "figure_metadata": measurement_data.get('figure_metadata')
    }
    
    try:
        db_measurement = models.Measurement(**model_data)
        
        # +++ DEBUG LOGGING +++
        logger.debug(f"--- CRUD Debug: Measurement Type before add --- Type: {type(db_measurement.measurement_type)}, Value: {repr(db_measurement.measurement_type)}")
        logger.debug(f"--- CRUD Debug: Creating {db_measurement.measurement_type} measurement with data: {model_data}")
        # +++ END DEBUG LOGGING +++
        
        db.add(db_measurement)
        db.commit()
        db.refresh(db_measurement)
        return db_measurement
    except Exception as e:
        db.rollback() # Rollback transaction on error
        logger.error(f"Error during measurement creation commit: {e}")
        # Log the model_data for inspection
        logger.debug(f"--- CRUD Debug: Data passed to model constructor --- {model_data}") 
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error during measurement creation: {e}")

def can_modify_measurement(db: Session, measurement_id: str, user_id: str) -> Optional[models.Measurement]:
    """
    Checks if a user can modify a measurement if:
    1. The user owns the measurement, OR
    2. The measurement is on an image shared with the user (allowing collaboration on shared images)
    
    Returns the measurement if allowed, or None if not.
    """
    # First get the measurement
    measurement = db.query(models.Measurement).filter(
        models.Measurement.id == measurement_id
    ).first()
    
    if not measurement:
        return None
    
    # If user owns the measurement, they can modify it
    if measurement.user_id == user_id:
        return measurement
    
    # Check if the image is shared with the user
    shared_access = db.query(models.SharedImageAccess).filter(
        models.SharedImageAccess.image_id == measurement.image_id,
        models.SharedImageAccess.user_id == user_id
    ).first()
    
    # If image is shared with user, they can modify any measurement on it (for collaboration)
    if shared_access:
        return measurement
    
    # If we reached here, user can't modify this measurement
    return None

def update_measurement(db: Session, measurement_id: str, measurement: MeasurementUpdate, user_id: str) -> Optional[models.Measurement]:
    """Updates a measurement, ensuring the user has permission to modify it."""
    db_measurement = can_modify_measurement(db, measurement_id, user_id)
    if not db_measurement:
        return None
    
    update_data = measurement.model_dump(exclude_unset=True)
    
    for key, value in update_data.items():
        if key == "label_offset" and value is not None:
            offset_x = value.get('x') if isinstance(value, dict) else getattr(value, 'x', None)
            offset_y = value.get('y') if isinstance(value, dict) else getattr(value, 'y', None)
            setattr(db_measurement, "label_offset_x", offset_x)
            setattr(db_measurement, "label_offset_y", offset_y)
        elif key == "is_label_custom_positioned" and value is not None:
            setattr(db_measurement, "is_label_custom_positioned", value)
        elif key == "is_label_visible" and value is not None: # Check if is_label_visible is explicitly in update_data
            setattr(db_measurement, "is_label_visible", value)
        elif key not in ["label_offset", "is_label_custom_positioned", "is_label_visible"]:
             # Handle other keys as before
            setattr(db_measurement, key, value)
        
    try:
        db.commit()
        db.refresh(db_measurement)
        return db_measurement
    except Exception as e:
        db.rollback()
        logger.error(f"Error during measurement update commit: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error during measurement update: {e}")

def delete_measurement(db: Session, measurement_id: str, user_id: str) -> Optional[Tuple[models.Measurement, List[str]]]:
    """Deletes a measurement, ensuring the user has permission to modify it.
    Also deletes any interval_region measurements that depend on this measurement.
    Returns the primarily deleted measurement object and a list of all deleted IDs (primary + dependents).
    """
    db_measurement_to_delete = can_modify_measurement(db, measurement_id, user_id)
    if not db_measurement_to_delete:
        return None

    dependents_to_delete_objects = []
    all_deleted_ids = [db_measurement_to_delete.id] # Start with the primary one

    # Find dependent interval_region measurements
    all_interval_regions = db.query(models.Measurement).filter(
        models.Measurement.measurement_type == MeasurementTypeEnum.INTERVAL_REGION.value,
        models.Measurement.image_id == db_measurement_to_delete.image_id # Optimization: only check on the same image
    ).all()

    for region in all_interval_regions:
        if region.id == db_measurement_to_delete.id: # Don't consider itself if it happens to be an interval region
            continue
        if region.figure_metadata: 
            metadata = region.figure_metadata if isinstance(region.figure_metadata, dict) else {}
            source_id1 = metadata.get('source_measurement_id1')
            source_id2 = metadata.get('source_measurement_id2')
            
            if measurement_id == source_id1 or measurement_id == source_id2:
                # No need to check can_modify_measurement for dependents here if we assume cascade delete rights.
                # If stricter checks were needed, one would call can_modify_measurement(db, region.id, user_id)
                dependents_to_delete_objects.append(region)
                all_deleted_ids.append(region.id)

    try:
        for dependent in dependents_to_delete_objects:
            logger.debug(f"--- CRUD Info: Auto-deleting dependent interval_region {dependent.id} due to source deletion ({measurement_id})")
            db.delete(dependent)
        
        db.delete(db_measurement_to_delete)
        db.commit()
        # db_measurement_to_delete is now stale due to commit, but its ID and attributes before delete are what we need.
        return db_measurement_to_delete, list(set(all_deleted_ids)) # Ensure unique IDs
    except Exception as e:
        db.rollback()
        logger.error(f"Error during measurement (and dependents) deletion commit: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error during measurement deletion: {e}")

# --- Batch Update Function --- 
def batch_update_measurements(
    db: Session, 
    image_id: str, 
    updates: List[MeasurementBatchUpdateItem], 
    user_id: str
) -> Dict[str, Any]:
    """
    Updates multiple measurements in a single transaction.
    Users can update measurements if:
    1. They own the measurements, OR
    2. The measurements are on an image shared with the user (allowing collaboration)
    """
    
    updated_measurements = []
    errors = {}
    updated_ids = []

    # Verify image accessibility (owned or shared)
    image = check_image_access(db, image_id, user_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Image {image_id} not found or user does not have access")
    
    # Check if the user owns the image or if it's shared
    is_owned = image.user_id == user_id
    
    # Keep track of IDs to update for efficient query
    measurement_ids_to_update = [item.measurementId for item in updates]

    # Build query based on ownership
    if is_owned:
        # If user owns the image, they can update all their measurements
        query = db.query(models.Measurement).filter(
            models.Measurement.id.in_(measurement_ids_to_update),
            models.Measurement.image_id == image_id, # Ensure they belong to the correct image
            models.Measurement.user_id == user_id   # Ensure they belong to the correct user
        )
    else:
        # If image is shared, user can update only their own measurements
        query = db.query(models.Measurement).filter(
            models.Measurement.id.in_(measurement_ids_to_update),
            models.Measurement.image_id == image_id, # Ensure they belong to the correct image
            models.Measurement.user_id == user_id   # Ensure they belong to the correct user
        )
    
    existing_measurements = query.all()
    existing_measurements_dict = {m.id: m for m in existing_measurements}

    for item in updates:
        measurement_id = item.measurementId
        update_data = item.data.model_dump(exclude_unset=True)
        
        db_measurement = existing_measurements_dict.get(measurement_id)
        
        if not db_measurement:
            errors[measurement_id] = "Measurement not found or not owned by user."
            continue # Skip to the next item
            
        try:
            # Update attributes directly on the fetched ORM object
            for key, value in update_data.items():
                # Special handling if needed (e.g., for points/JSON)
                setattr(db_measurement, key, value)
            updated_ids.append(measurement_id) # Track successfully prepared updates
        except Exception as e:
            errors[measurement_id] = f"Error preparing update: {e}"
            # Potentially skip this measurement or handle error

    # Perform commit if there were successful updates prepared
    if updated_ids:
        try:
            db.commit()
            # Re-fetch updated measurements to return the latest state
            # Filter by the IDs that were successfully processed before commit
            updated_measurements_orm = db.query(models.Measurement).filter(
                models.Measurement.id.in_(updated_ids)
            ).all()
            # Convert ORM objects back to Pydantic models for the response
            updated_measurements = [Measurement.model_validate(m) for m in updated_measurements_orm]
            
        except Exception as e:
            db.rollback()
            logger.error(f"Error during batch measurement update commit: {e}")
            # Mark all attempted updates as failed if commit fails
            for mid in updated_ids:
                if mid not in errors:
                    errors[mid] = f"Database error during commit: {e}"
            # Clear the successfully updated list as the commit failed
            updated_measurements = []
            # Re-raise or handle the exception appropriately
            # raise HTTPException(status_code=500, detail=f"Database error during batch commit: {e}")
    else:
        # No updates were successfully prepared, maybe rollback if any changes were staged?
        db.rollback() # Rollback any potential unintended changes

    return {"updated_measurements": updated_measurements, "errors": errors}
# --- End Batch Update Function --- 

def get_multi_by_ids_and_owner(
    db: Session, 
    *, 
    owner_id: str,
    ids: List[str]
) -> List[models.Measurement]:
    """Fetches multiple measurements by their UUIDs, ensuring they belong to the specified owner."""
    if not ids:
        return [] # Return empty list if no IDs are provided
        
    return db.query(models.Measurement).filter(
        models.Measurement.id.in_(ids),
        models.Measurement.user_id == owner_id
    ).all()

# --- NEW: Batch Delete Function --- 
def batch_delete_measurements_by_ids(db: Session, measurement_ids: List[str], user_id: str) -> Tuple[int, List[str]]:
    """
    Deletes multiple measurements by their IDs, ensuring the user has permission to modify them.
    Also transitively deletes any interval_region measurements dependent on the specified measurements.

    Args:
        db: The database session.
        measurement_ids: A list of measurement UUIDs to initially target for deletion.
        user_id: The ID of the user requesting the deletion.

    Returns:
        A tuple: (count_of_deleted_measurements, list_of_deleted_measurement_ids).
    """
    logger.debug(f"--- CRUD batch_delete --- User: {user_id}, Initial IDs: {measurement_ids}")
    
    if not measurement_ids or not isinstance(measurement_ids, list):
        logger.debug("--- CRUD batch_delete --- Invalid or empty initial measurement_ids list.")
        return 0, []
    
    string_measurement_ids = {str(m_id) for m_id in measurement_ids}
    all_ids_to_consider_for_deletion = set(string_measurement_ids)

    all_interval_regions_in_db = db.query(models.Measurement).filter(
        models.Measurement.measurement_type == MeasurementTypeEnum.INTERVAL_REGION.value
    ).all()

    current_potential_sources = set(string_measurement_ids)
    
    for region in all_interval_regions_in_db:
        if region.figure_metadata:
            metadata = region.figure_metadata if isinstance(region.figure_metadata, dict) else {}
            source_id1 = metadata.get('source_measurement_id1')
            source_id2 = metadata.get('source_measurement_id2')
            
            if source_id1 in current_potential_sources or source_id2 in current_potential_sources:
                all_ids_to_consider_for_deletion.add(str(region.id))

    logger.debug(f"--- CRUD batch_delete --- All IDs to consider (initial + dependents): {all_ids_to_consider_for_deletion}")

    if not all_ids_to_consider_for_deletion:
        logger.debug("--- CRUD batch_delete --- No measurements to consider after finding dependents.")
        return 0, []

    candidate_measurements = db.query(models.Measurement).filter(
        models.Measurement.id.in_(list(all_ids_to_consider_for_deletion))
    ).all()

    if not candidate_measurements:
        logger.debug("--- CRUD batch_delete --- No matching measurements found in DB for considered IDs.")
        return 0, []
        
    measurements_to_delete_authorized = []
    image_ids_of_candidates = {m.image_id for m in candidate_measurements}
    
    owned_images_by_user = db.query(models.Image.id).filter(
        models.Image.id.in_(image_ids_of_candidates),
        models.Image.user_id == user_id,
        models.Image.is_deleted == False
    ).all()
    owned_image_ids_set = {img_id for img_id, in owned_images_by_user}

    shared_images_for_user = db.query(models.SharedImageAccess.image_id).filter(
        models.SharedImageAccess.user_id == user_id,
        models.SharedImageAccess.image_id.in_(image_ids_of_candidates)
    ).all()
    shared_image_ids_set = {img_id for img_id, in shared_images_for_user}

    for m in candidate_measurements:
        can_delete = False
        if m.user_id == user_id:
            can_delete = True
        elif m.image_id in shared_image_ids_set:
            can_delete = True 
        
        if can_delete:
            measurements_to_delete_authorized.append(m)
        else:
            logger.debug(f"--- CRUD batch_delete --- User {user_id} not authorized to delete measurement {m.id}")

    if not measurements_to_delete_authorized:
        logger.debug("--- CRUD batch_delete --- No measurements authorized for deletion by this user.")
        return 0, []
    
    authorized_deleted_ids = [m.id for m in measurements_to_delete_authorized]

    try:
        for measurement_to_delete in measurements_to_delete_authorized:
            db.delete(measurement_to_delete)
        
        db.commit()
        deleted_count = len(measurements_to_delete_authorized)
        logger.debug(f"--- CRUD batch_delete --- Successfully deleted {deleted_count} measurements (including dependents).")
        return deleted_count, authorized_deleted_ids
    except Exception as e:
        db.rollback()
        logger.debug(f"--- CRUD batch_delete --- Exception during final batch deletion commit: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error during batch measurement deletion: {str(e)}"
        )
# --- End Batch Delete Function ---

def create_multi(
    db: Session, *, objs_in: List[MeasurementCreate], owner_id: str
) -> List[models.Measurement]:
    """Create multiple measurement objects."""
    
    db_objs = []
    for obj_in in objs_in:
        # Convert points and control_points from Pydantic models to dicts
        points_data = [p.model_dump() for p in obj_in.points] if obj_in.points else None
        control_points_data = [cp.model_dump() for cp in obj_in.control_points] if obj_in.control_points else None

        # Explicitly construct the data dictionary for the model
        model_data = {
            "user_id": owner_id,
            "image_id": obj_in.image_id,
            "measurement_type": obj_in.measurement_type, # Pass enum directly
            "points": points_data, # Use converted list of dicts
            "control_points": control_points_data, # Use converted list of dicts
            "tool_mode": obj_in.tool_mode,
            "label": obj_in.label,
            "value": obj_in.value,
            "unit": obj_in.unit,
            "color": obj_in.color,
            # Add any other necessary fields from MeasurementCreate that map to Measurement model
        }
        
        # Remove None values IF the model column is not nullable
        # (Assuming all relevant columns here ARE nullable or have defaults)
        # Example if a field 'optional_field' wasn't nullable:
        # if model_data.get('optional_field') is None:
        #     del model_data['optional_field']
        
        db_objs.append(models.Measurement(**model_data))

    db.add_all(db_objs)
    db.commit()
    # Refresh objects to get IDs assigned by the DB
    for db_obj in db_objs:
        db.refresh(db_obj)
    return db_objs

def get_measurements_for_image_ids(db, image_ids, user_id):
    """Return all measurements for the given image IDs and user ID, including shared images."""
    # First, get a list of all accessible images (both owned and shared)
    accessible_images = db.query(models.Image).filter(
        models.Image.id.in_(image_ids),
        or_(
            models.Image.user_id == user_id,
            models.Image.id.in_(
                db.query(models.SharedImageAccess.image_id)
                .filter(
                    models.SharedImageAccess.user_id == user_id,
                    models.SharedImageAccess.image_id.in_(image_ids)
                )
            )
        ),
        models.Image.is_deleted == False
    ).all()
    
    # Extract the IDs of all accessible images
    accessible_image_ids = [img.id for img in accessible_images]
    
    # If no accessible images found, return empty list
    if not accessible_image_ids:
        return []
    
    # For each accessible image, determine if it's owned or shared
    owned_image_ids = [img.id for img in accessible_images if img.user_id == user_id]
    shared_image_ids = [img.id for img in accessible_images if img.user_id != user_id]
    
    # Build the query:
    # 1. For owned images, return only the user's measurements
    # 2. For shared images, return all measurements regardless of creator
    query = db.query(models.Measurement).filter(
        or_(
            # The user's measurements on their own images
            and_(
                models.Measurement.image_id.in_(owned_image_ids),
                models.Measurement.user_id == user_id
            ),
            # All measurements on shared images
            models.Measurement.image_id.in_(shared_image_ids)
        )
    )
    
    return query.all()
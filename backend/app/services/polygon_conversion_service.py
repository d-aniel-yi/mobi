import cv2
import numpy as np
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
import logging

from app.db import models
from app.schemas import measurement as measurement_schema
from app.crud import crud_measurement, crud_image
from app.core.enums import MeasurementTypeEnum
from app.services.path_optimization.optimizers import optimize_polygon_edges
from app.utils.measurement_utils import recalculate_measurement_value

logger = logging.getLogger(__name__)

def snap_polygon_to_edges(
    db: Session, 
    measurement_id: str, 
    user: models.User,
    # Potentially add graph_params here if to be configurable later
) -> models.Measurement:
    """
    Converts a regular polygon measurement to an edge-snapped polygon by optimizing its vertices to nearby edges.
    """
    logger.info(f"User {user.id} attempting to snap polygon {measurement_id} to edges.")

    # 1. Fetch measurement and check permissions & type
    db_measurement = crud_measurement.can_modify_measurement(db, measurement_id=measurement_id, user_id=user.id)
    if not db_measurement:
        logger.warning(f"Measurement {measurement_id} not found or user {user.id} lacks permission.")
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or permission denied")

    if db_measurement.measurement_type != MeasurementTypeEnum.POLYGON.value:
        logger.warning(f"Measurement {measurement_id} is not a regular polygon (type: {db_measurement.measurement_type}). Cannot snap.")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only regular polygons can be snapped to edges.")

    # 2. Fetch associated image
    db_image = crud_image.get_accessible_image_by_id(db=db, image_id=db_measurement.image_id, user_id=user.id)
    if not db_image:
        logger.error(f"Image {db_measurement.image_id} for measurement {measurement_id} not found or accessible by user {user.id}.")
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated image not found or not accessible")

    # 3. Load grayscale image
    try:
        grayscale_image = cv2.imread(db_image.path, cv2.IMREAD_GRAYSCALE)
        if grayscale_image is None:
            raise ValueError(f"cv2.imread returned None for image path: {db_image.path}")
        logger.info(f"Grayscale image {db_image.path} loaded for snapping polygon {measurement_id}.")
    except Exception as e:
        logger.error(f"Failed to load grayscale image {db_image.path} for polygon snapping: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to load image data for processing")

    # 4. Get original vertices
    if not db_measurement.points or not isinstance(db_measurement.points, list) or len(db_measurement.points) < 3:
        logger.warning(f"Polygon {measurement_id} has invalid or insufficient points for snapping.")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Polygon has invalid or insufficient points.")
    
    original_vertices = []
    original_vertices_api_format = []
    for p_item in db_measurement.points:
        if isinstance(p_item, dict) and 'x' in p_item and 'y' in p_item:
            # Store in API format for potential use as control_points
            original_vertices_api_format.append({ "x": float(p_item['x']), "y": float(p_item['y']) })
            original_vertices.append((float(p_item['x']), float(p_item['y'])))
        else:
            logger.error(f"Invalid point format in polygon {measurement_id}: {p_item}")
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid point format in polygon data.")

    # 5. Call optimize_polygon_edges
    # Using default optimizer parameters for now. These could be exposed via graph_params if needed.
    try:
        logger.debug(f"Calling optimize_polygon_edges for {measurement_id} with {len(original_vertices)} vertices.")
        snapped_points_raw = optimize_polygon_edges(
            image_id=db_image.id,
            vertices=original_vertices,
            grayscale_image=grayscale_image,
            # Default parameters from optimize_polygon_edges signature:
            use_astar=False,
            graph_base_cost=1.0,
            subdivision_threshold_px=75,
            gaussian_sigma=1.0,
            snap_radius_percent=1.0,
            snap_falloff_factor=0.33,
            post_smoothing_sigma=1.0,
            use_pyramid=True,
            pyramid_corridor_width_px=20,
            debug_image_dir=None # Or configure a debug directory
        )
        if not snapped_points_raw:
            logger.warning(f"optimize_polygon_edges returned no points for {measurement_id}. Snapping might have failed or resulted in an empty polygon.")
            # Decide if to raise error or return original. For now, let's treat as failure.
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Edge snapping resulted in no valid points.")
        
        snapped_points_api_format = [{ "x": p["x"], "y": p["y"] } for p in snapped_points_raw]
        logger.info(f"Polygon {measurement_id} snapped to {len(snapped_points_api_format)} edge points.")

    except Exception as e:
        logger.error(f"Error during optimize_polygon_edges for {measurement_id}: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error during edge snapping process: {str(e)}")

    # 6. Recalculate value and unit for the new shape
    scale_info = None
    if db_image.scale_pixels and db_image.scale_real_world_value and db_image.scale_unit and db_image.scale_real_world_value > 0:
        scale_info = {
            "pixelsPerUnit": db_image.scale_pixels / db_image.scale_real_world_value,
            "unit": db_image.scale_unit
        }
    
    recalculation_input = {
        'points': snapped_points_api_format, # Use the new snapped points
        'measurement_type': MeasurementTypeEnum.POLYGON.value # Ensure this is always POLYGON for area/perimeter calculation
    }
    recalculated_props = recalculate_measurement_value(recalculation_input, scale_info)
    logger.debug(f"Recalculated properties for snapped polygon {measurement_id}: {recalculated_props}")

    # 7. Prepare update data
    update_data_dict = {
        "image_id": db_measurement.image_id, 
        "points": snapped_points_api_format,
        "measurement_type": MeasurementTypeEnum.POLYGON, # Keep original type POLYGON
        "tool_mode": "edge_path", # Explicitly set tool_mode to edge_path
        "control_points": original_vertices_api_format, # Set original vertices as control points
        "value": recalculated_props['value'],
        "unit": recalculated_props['unit']
    }

    try:
        update_schema = measurement_schema.MeasurementUpdate(**update_data_dict)
    except Exception as pydantic_error:
        logger.error(f"Pydantic validation failed for snapped polygon update data {measurement_id}: {pydantic_error}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Internal error preparing update data for snapped polygon.")

    # 8. Update measurement in DB
    try:
        updated_measurement = crud_measurement.update_measurement(
            db=db, 
            measurement_id=measurement_id, 
            measurement=update_schema, 
            user_id=user.id
        )
        if not updated_measurement:
            logger.error(f"Failed to update measurement {measurement_id} after snapping, crud returned None.")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to save snapped polygon data.")
        
        logger.info(f"Polygon {measurement_id} successfully converted to EDGE_POLYGON.")
        return updated_measurement
    except HTTPException as http_exc:
        db.rollback()
        raise http_exc # Re-raise known HTTP exceptions
    except Exception as e:
        db.rollback()
        logger.error(f"Failed to update measurement {measurement_id} in DB after snapping: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to save updated measurement after snapping: {str(e)}") 
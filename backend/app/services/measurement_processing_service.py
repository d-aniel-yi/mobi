import os
import cv2
import numpy as np
from typing import List, Dict, Any, Optional, Tuple, Literal
from uuid import uuid4
from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime
import math
import logging

from app.core.config import get_settings
from app.db.database import get_db
from app.db import models
from app.crud import crud_processing, crud_image, crud_measurement
from app.schemas import processing as processing_schema
from app.schemas.processing import IntervalRegionData
from app.schemas import measurement as measurement_schema
from app.services import image_service


from app.core.enums import MeasurementTypeEnum
from app.services.path_optimization.optimizers import optimize_path_graph_search, optimize_polygon_edges
from app.services.path_optimization.point_snapping import snap_endpoints_to_edges
from app.utils.measurement_utils import recalculate_measurement_value

# Initialize logger for this module
logger = logging.getLogger(__name__)
def reoptimize_measurement(
    db: Session,
    measurement_id: str,
    user: models.User,
    updated_control_points: List[measurement_schema.Point],
    graph_params: Optional[Dict[str, Any]] = None,
    debug_image_dir: Optional[str] = None
) -> models.Measurement:
    """
    Re-optimizes an existing measurement created with the 'edge_path' tool mode.

    Args:
        db: Database session.
        measurement_id: The UUID string of the measurement to reoptimize.
        user: The authenticated user object.
        updated_control_points: List of new control points from the frontend.
        graph_params: Optional dictionary of graph search parameters to override defaults.
        debug_image_dir: Optional path to save debug images. If None, saving is skipped.

    Returns:
        The updated Measurement database object.

    Raises:
        HTTPException: If the measurement or image is not found, the user doesn't have permission,
                     the tool_mode is incorrect, image loading fails, or optimization fails.
    """
    logger.info(f"Starting re-optimization for measurement {measurement_id} by user {user.id}")

    # 1. Fetch measurement and check permissions
    db_measurement = crud_measurement.can_modify_measurement(db, measurement_id=measurement_id, user_id=user.id)
    if db_measurement is None:
        logger.warning(f"Measurement {measurement_id} not found or user {user.id} lacks permission.")
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or user lacks permission")

    # 2. Verify tool mode
    if db_measurement.tool_mode != 'edge_path':
        logger.error(f"Measurement {measurement_id} tool_mode is '{db_measurement.tool_mode}', not 'edge_path'. Cannot reoptimize.")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Optimization only allowed for measurements created with 'edge_path' tool mode."
        )

    # 3. Fetch associated image using the correct function and passing user_id
    db_image = crud_image.get_accessible_image_by_id(db=db, image_id=db_measurement.image_id, user_id=user.id)
    if not db_image:
        # Check if the image exists at all but user lacks access, or if it truly doesn't exist
        image_exists = db.query(models.Image).filter(models.Image.id == db_measurement.image_id).first()
        if image_exists:
             logger.warning(f"User {user.id} does not have access to image {db_measurement.image_id} associated with measurement {measurement_id}.")
             raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User does not have access to the associated image")
        else:
            logger.error(f"Image {db_measurement.image_id} associated with measurement {measurement_id} not found.")
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated image not found")

    # Image is accessible, no need for the redundant owner check below
    # if db_image.user_id != user.id: ... (Removed redundant check)

    # 4. Load grayscale image
    logger.debug(f"Loading grayscale image: {db_image.path}")
    try:
        grayscale_image = cv2.imread(db_image.path, cv2.IMREAD_GRAYSCALE)
        if grayscale_image is None:
            raise ValueError(f"cv2.imread returned None for image path: {db_image.path}")
        logger.info(f"Grayscale image loaded successfully ({grayscale_image.shape[1]}x{grayscale_image.shape[0]}).")
    except Exception as e:
        logger.error(f"Failed to load grayscale image {db_image.path}: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to load image data: {e}")

    # 5. Determine measurement type and prepare control points
    measurement_type = db_measurement.measurement_type
    control_points_tuples: List[Tuple[float, float]] = [(p.x, p.y) for p in updated_control_points]

    optimized_points: Optional[List[Dict[str, int]]] = None
    
    # --- Define Debug Directory --- 
    # Remove local definition, use passed argument
    # DEBUG_OPTIMIZATION_DIR = "/app/debug_optimization_output" 
    # enable_debug = True # Or read from config/measurement metadata?
    # debug_dir = DEBUG_OPTIMIZATION_DIR if enable_debug else None
    # Use the passed debug_image_dir directly
    debug_dir = debug_image_dir 

    # Rename keys to match the expected parameter names in path_optimization functions
    raw_kwargs = graph_params if graph_params is not None else {}
    optimization_kwargs = {}
    for key, value in raw_kwargs.items():
        if value is None: # Skip None values
            continue
            
        # Determine the correct key for the optimization function
        if key == 'graph_enable_denoise':
            new_key = 'enable_adaptive_denoise'
        elif key == 'graph_denoise_strength':
            new_key = 'denoise_strength_factor'
        elif key == 'graph_base_cost':
            new_key = 'graph_base_cost' # Keep the prefix for this specific key
        else:
            # General rename (remove 'graph_') for others
            new_key = key.replace('graph_', '')
            
        optimization_kwargs[new_key] = value
        
    logger.info(f"Passing optimization kwargs after renaming: {optimization_kwargs}")

    # 6. Call appropriate optimization function with unpacked kwargs
    try:
        if measurement_type == MeasurementTypeEnum.EDGE_PATH.value:
            logger.info(f"Calling optimize_path_graph_search for measurement {measurement_id}")
            # +++ Log the actual kwargs being passed +++
            logger.debug(f"  optimize_path_graph_search kwargs: {optimization_kwargs}")
            # +++ End Log +++
            optimized_points = optimize_path_graph_search(
                image_id=db_image.id,
                control_points=control_points_tuples,
                grayscale_image=grayscale_image,
                debug_image_dir=debug_dir,
                **optimization_kwargs
            )
        elif measurement_type == MeasurementTypeEnum.POLYGON.value:
            logger.info(f"Calling optimize_polygon_edges for measurement {measurement_id}")
            logger.debug(f"  optimize_polygon_edges kwargs: {optimization_kwargs}")
            optimized_points = optimize_polygon_edges(
                image_id=db_image.id,
                vertices=control_points_tuples,
                grayscale_image=grayscale_image,
                debug_image_dir=debug_dir,
                **optimization_kwargs
            )
        else:
            # This case should ideally not happen if tool_mode check is robust
            logger.error(f"Unsupported measurement type '{measurement_type}' for edge path re-optimization.")
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Cannot optimize measurement type '{measurement_type}'")

        if optimized_points is None:
            logger.error(f"Optimization function returned None for measurement {measurement_id}.")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Path optimization failed")
            
        logger.info(f"Optimization successful for measurement {measurement_id}. New path has {len(optimized_points)} points.")

    except Exception as e:
        logger.error(f"Error during path optimization call for measurement {measurement_id}: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error during optimization process: {e}")

    # 7. Prepare update data
    control_points_for_update = [p.model_dump() for p in updated_control_points]
    
    # --- Recalculate Value/Unit based on OPTIMIZED points ---
    recalculation_input = {
        'points': optimized_points,
        'measurement_type': measurement_type # Use the string value
    }
    # Use image scale if available
    scale_info = None
    if db_image.scale_pixels and db_image.scale_real_world_value and db_image.scale_unit and db_image.scale_real_world_value > 0:
        scale_info = {
            "pixelsPerUnit": db_image.scale_pixels / db_image.scale_real_world_value,
            "unit": db_image.scale_unit
        }
    recalculated = recalculate_measurement_value(recalculation_input, scale_info)
    logger.info(f"Recalculated value={recalculated['value']} {recalculated['unit']} after optimization.")
    # --- End Recalculation ---
    
    # Construct a complete MeasurementUpdate object
    update_data_dict = {
        "image_id": db_measurement.image_id,
        "measurement_type": db_measurement.measurement_type, # Keep original type
        "label": db_measurement.label, # Keep original label
        "color": db_measurement.color, # Keep original color
        "metadata": db_measurement.metadata, # Keep original metadata
        "control_points": control_points_for_update, # Update control points
        "points": optimized_points, # Update points with optimized path
        "value": recalculated['value'], # Update with recalculated value
        "unit": recalculated['unit'], # Update with recalculated unit
        "tool_mode": db_measurement.tool_mode # Keep original tool_mode
    }
    # Remove None values to avoid overwriting existing DB values unintentionally
    update_data_dict = {k: v for k, v in update_data_dict.items() if v is not None}

    # Validate the dictionary against the MeasurementUpdate schema
    try:
         update_data_schema = measurement_schema.MeasurementUpdate(**update_data_dict)
    except Exception as pydantic_error:
         logger.error(f"Pydantic validation failed preparing update data: {pydantic_error}")
         raise HTTPException(status_code=500, detail="Internal error preparing update data.")

    # 8. Update measurement in DB
    try:
        updated_measurement = crud_measurement.update_measurement(
            db=db, 
            measurement_id=measurement_id, # Pass ID
            measurement=update_data_schema, # Pass the update schema
            user_id=user.id # Pass user ID
        )
        # No need to call update_measurement again which re-fetches
        # crud_measurement.update should commit and refresh the db_obj
        logger.info(f"Measurement {measurement_id} successfully updated in database after re-optimization.")
        
        # Check if update succeeded (update_measurement returns None on failure/permission issue)
        if updated_measurement is None:
             logger.error(f"crud_measurement.update_measurement returned None for {measurement_id}, possibly due to permission issue during update.")
             # Although can_modify was checked earlier, check again just in case
             raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Failed to update measurement, possibly due to permissions or it was deleted.")
             
        return updated_measurement
    except HTTPException as http_exc:
        # Re-raise HTTPExceptions (like 404 from update_measurement)
        db.rollback() 
        raise http_exc
    except Exception as e:
        logger.error(f"Failed to update measurement {measurement_id} in DB after optimization: {e}", exc_info=True)
        db.rollback() # Ensure rollback on update failure
        # +++ Use imported status +++
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to save updated measurement: {e}")

def resnap_measurement(
    db: Session,
    measurement_id: str,
    user: models.User,
    updated_control_points: List[measurement_schema.Point],
    points_to_resnap: Optional[List[int]] = None,
    graph_params: Optional[Dict[str, Any]] = None,
    tool_parameters: Optional[Dict[str, Any]] = None
) -> models.Measurement:
    """
    Re-snaps an existing distance measurement with edge snapping enabled.
    """
    logger.info(f"Starting re-snapping for measurement {measurement_id} by user {user.id}")
    logger.info(f"[Resnap] tool_parameters received: {tool_parameters}")
    logger.info(f"[Resnap] points_to_resnap received: {points_to_resnap}")

    db_measurement = crud_measurement.can_modify_measurement(db, measurement_id=measurement_id, user_id=user.id)
    if db_measurement is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or user lacks permission")

    if db_measurement.tool_mode != 'distance_edge_snap':
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Re-snapping only allowed for measurements created with 'distance_edge_snap' tool mode."
        )

    db_image = crud_image.get_accessible_image_by_id(db=db, image_id=db_measurement.image_id, user_id=user.id)
    if not db_image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated image not found")

    try:
        grayscale_image = cv2.imread(db_image.path, cv2.IMREAD_GRAYSCALE)
        if grayscale_image is None:
            raise ValueError(f"cv2.imread returned None for image path: {db_image.path}")
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to load image data: {e}")

    control_points_tuples: List[Tuple[float, float]] = [(p.x, p.y) for p in updated_control_points]

    try:
        # Merge graph_params and tool_parameters for the snapping function
        combined_params = {}
        if graph_params:
            combined_params.update(graph_params)
        if tool_parameters:
            combined_params.update(tool_parameters)
            
        logger.info(f"[Resnap] Combined params for snapping: {combined_params}")
        
        # Add points_to_resnap to the combined params if provided
        if points_to_resnap is not None:
            combined_params['points_to_resnap'] = points_to_resnap
        
        snapped_points = snap_endpoints_to_edges(
            image_id=db_image.id,
            control_points=control_points_tuples,
            grayscale_image=grayscale_image,
            **combined_params
        )
        if snapped_points is None:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Point snapping failed")

        optimized_points = [{'x': p[0], 'y': p[1]} for p in snapped_points]

    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error during point snapping process: {e}")

    control_points_for_update = [p.model_dump() for p in updated_control_points]

    recalculation_input = {
        'points': optimized_points,
        'measurement_type': db_measurement.measurement_type
    }
    scale_info = None
    if db_image.scale_pixels and db_image.scale_real_world_value and db_image.scale_unit and db_image.scale_real_world_value > 0:
        scale_info = {
            "pixelsPerUnit": db_image.scale_pixels / db_image.scale_real_world_value,
            "unit": db_image.scale_unit
        }
    recalculated = recalculate_measurement_value(recalculation_input, scale_info)

    update_data_dict = {
        "image_id": db_measurement.image_id,
        "control_points": control_points_for_update,
        "points": optimized_points,
        "value": recalculated['value'],
        "unit": recalculated['unit'],
    }
    
    update_data_schema = measurement_schema.MeasurementUpdate(**update_data_dict)

    try:
        updated_measurement = crud_measurement.update_measurement(
            db=db, 
            measurement_id=measurement_id,
            measurement=update_data_schema,
            user_id=user.id
        )
        if updated_measurement is None:
             raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Failed to update measurement, possibly due to permissions or it was deleted.")
             
        return updated_measurement
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to save updated measurement: {e}")

Point = Tuple[float, float]
Segment = Tuple[Point, Point]

def find_segment_intersection(
    segment: Segment, 
    sampling_value: float, 
    direction: Literal['horizontal', 'vertical']
) -> Optional[Point]:
    """Finds the intersection point of a line segment with a horizontal/vertical line.

    Args:
        segment: A tuple containing two points (x, y) defining the segment.
        sampling_value: The y-coordinate (for horizontal) or x-coordinate (for vertical) 
                        of the sampling line.
        direction: 'horizontal' (sampling line is y=sampling_value) or 
                   'vertical' (sampling line is x=sampling_value).

    Returns:
        The intersection point (x, y) if it exists within the segment bounds, 
        otherwise None.
    """
    p1, p2 = segment
    x1, y1 = p1
    x2, y2 = p2

    if direction == 'horizontal':
        # Sampling line is y = sampling_value
        # Check if the line crosses the y-range of the segment
        if not ((y1 <= sampling_value <= y2) or (y2 <= sampling_value <= y1)):
            return None

        # Handle vertical segment
        if x1 == x2:
            # Intersection only if the sampling line IS the segment's y coord (unlikely with floats)
            # Or more relevantly, if the vertical segment *is* at the sampling y
            # But since we already checked y-range, a vertical segment intersects only if sampling_value is y1 or y2
            # However, the line y=sampling_value spans horizontally, so it intersects the vertical segment at (x1, sampling_value)
            # as long as the y-value is within range (checked above).
             return (x1, sampling_value)

        # Handle horizontal segment
        if y1 == y2:
             # Segment is horizontal, intersects only if it lies *on* the sampling line
             # In this case, any point on the segment is an 'intersection'.
             # This function is designed to find a single intersection point for calculating distances later.
             # Returning None or a specific point (like midpoint) is a design choice.
             # For finding extrema later, maybe it's better to return None here, as it doesn't define a unique crossing point?
             # Let's return None for now, assuming we need distinct crossing points for min/max span.
            return None # Or handle as needed if horizontal segments should contribute
            
        # Sloped segment: Calculate intersection using linear interpolation
        # Formula: x = x1 + (sampling_value - y1) * (x2 - x1) / (y2 - y1)
        if y1 == y2: # Avoid division by zero (already handled above, but defensive)
            return None 
            
        intersect_x = x1 + (sampling_value - y1) * (x2 - x1) / (y2 - y1)
        
        # Check if the intersection x-coordinate is within the segment's x-range
        if (x1 <= intersect_x <= x2) or (x2 <= intersect_x <= x1):
            return (intersect_x, sampling_value)
        else:
            return None
            
    elif direction == 'vertical':
        # Sampling line is x = sampling_value
        # Check if the line crosses the x-range of the segment
        if not ((x1 <= sampling_value <= x2) or (x2 <= sampling_value <= x1)):
            return None

        # Handle horizontal segment
        if y1 == y2:
            # Intersects horizontal segment at (sampling_value, y1) if x is in range
            return (sampling_value, y1)
        
        # Handle vertical segment
        if x1 == x2:
            # Segment is vertical, intersects only if it lies *on* the sampling line
            # Similar to the horizontal case above, return None for now.
            return None # Or handle as needed
            
        # Sloped segment: Calculate intersection using linear interpolation
        # Formula: y = y1 + (sampling_value - x1) * (y2 - y1) / (x2 - x1)
        if x1 == x2: # Avoid division by zero (already handled)
             return None
             
        intersect_y = y1 + (sampling_value - x1) * (y2 - y1) / (x2 - x1)

        # Check if the intersection y-coordinate is within the segment's y-range
        if (y1 <= intersect_y <= y2) or (y2 <= intersect_y <= y1):
            return (sampling_value, intersect_y)
        else:
            return None
    else:
        # Should not happen due to earlier validation
        return None

# Helper function to get raw interval data points and distances
def _get_raw_interval_data(
    points1_tuples: List[Tuple[float, float]],
    points2_tuples: List[Tuple[float, float]],
    direction: Literal['horizontal', 'vertical'],
    min_perp_coord: float,
    max_perp_coord: float,
    pixel_interval: float,
    pixels_per_unit: Optional[float],
    base_unit: str  # e.g., 'mm' if scaled, or 'px' if not
) -> List[Dict[str, Any]]:
    """
    Calculates raw data for interval points and distances.

    Returns:
        A list of dictionaries, each containing:
        {'point1': {'x', 'y'}, 'point2': {'x', 'y'}, 'distance': float, 'unit': str}
    """
    raw_interval_output: List[Dict[str, Any]] = []
    current_perp_coord = min_perp_coord

    while current_perp_coord <= max_perp_coord:
        sampling_value = current_perp_coord
        intersections_m1: List[Point] = []
        intersections_m2: List[Point] = []

        # Find Intersection Points for Measurement 1
        for i in range(len(points1_tuples) - 1):
            segment: Segment = (points1_tuples[i], points1_tuples[i+1])
            intersection = find_segment_intersection(segment, sampling_value, direction)
            if intersection:
                intersections_m1.append(intersection)
        
        # Find Intersection Points for Measurement 2
        for i in range(len(points2_tuples) - 1):
            segment: Segment = (points2_tuples[i], points2_tuples[i+1])
            intersection = find_segment_intersection(segment, sampling_value, direction)
            if intersection:
                intersections_m2.append(intersection)

        if not intersections_m1 or not intersections_m2:
            # print(f"Skipping interval at {sampling_value:.2f}: No intersections found for one or both measurements.")
            current_perp_coord += pixel_interval
            continue

        min_distance_pixels = float('inf')
        closest_pair_points: Optional[Tuple[Point, Point]] = None

        for p1_intersect in intersections_m1:
            for p2_intersect in intersections_m2:
                coord1 = p1_intersect[0] if direction == 'horizontal' else p1_intersect[1]
                coord2 = p2_intersect[0] if direction == 'horizontal' else p2_intersect[1]
                current_distance = abs(coord1 - coord2)

                if current_distance < min_distance_pixels:
                    min_distance_pixels = current_distance
                    closest_pair_points = (p1_intersect, p2_intersect)

        if closest_pair_points is None or min_distance_pixels == float('inf'):
            # print(f"Skipping interval at {sampling_value:.2f}: Could not determine closest pair.")
            current_perp_coord += pixel_interval
            continue
        
        distance_val = min_distance_pixels
        current_unit = 'px'
        if pixels_per_unit is not None and pixels_per_unit > 0:
            distance_val = min_distance_pixels / pixels_per_unit
            current_unit = base_unit
        
        p1_data, p2_data = closest_pair_points
        raw_interval_output.append({
            'point1': {'x': p1_data[0], 'y': p1_data[1]},
            'point2': {'x': p2_data[0], 'y': p2_data[1]},
            'distance': distance_val,
            'unit': current_unit
        })

        current_perp_coord += pixel_interval
    
    return raw_interval_output

async def calculate_interval_distances(
    db: Session, 
    *, 
    image_id: str,
    owner_id: str,
    calc_input: processing_schema.IntervalCalculationRequest
) -> processing_schema.IntervalRegionData:
    """
    Calculates data needed for an IntervalRegion: polygon points and average distance.
    This function no longer saves individual DISTANCE measurements.
    """
    # 1. Fetch Image and verify access
    db_image = crud_image.get_accessible_image_by_id(db=db, image_id=image_id, user_id=owner_id)
    if not db_image:
        raise HTTPException(status_code=404, detail=f"Image with id {image_id} not found or user doesn't have access to it")

    # 2. Fetch Measurements
    if len(calc_input.measurement_ids) != 2:
        raise HTTPException(status_code=400, detail="Exactly two measurement IDs must be provided")

    measurements = crud_measurement.get_multi_by_ids_and_owner(
        db=db, owner_id=owner_id, ids=calc_input.measurement_ids
    )
    
    if len(measurements) != 2:
        found_ids = {m.id for m in measurements}
        missing_ids = set(calc_input.measurement_ids) - found_ids
        if missing_ids:
            raise HTTPException(status_code=404, detail=f"Measurements not found or not owned: {missing_ids}")
        else: 
             raise HTTPException(status_code=404, detail="Could not retrieve both specified measurements.")

    for m in measurements:
        if m.image_id != db_image.id:
             raise HTTPException(
                 status_code=400, 
                 detail=f"Measurement ID {m.id} does not belong to image ID {image_id}"
             )
            
    compatible_types = {'path', 'distance', 'edge_path'}
    for m in measurements:
        if m.measurement_type not in compatible_types:
             raise HTTPException(
                status_code=400, 
                detail=f"Measurement ID {m.id} has incompatible type '{m.measurement_type}'. Expected one of {compatible_types}"
            )

    measurement1, measurement2 = measurements[0], measurements[1]

    # 3. Determine Units for distance conversion (pixels_per_unit_ratio and determined_interval_unit are still needed by _get_raw_interval_data)
    determined_interval_unit = 'px' # Default unit if no scale
    pixels_per_unit_ratio: Optional[float] = None 

    if db_image.scale_pixels and db_image.scale_real_world_value and db_image.scale_unit and db_image.scale_real_world_value > 0:
        calculated_ratio = db_image.scale_pixels / db_image.scale_real_world_value
        if calculated_ratio > 0:
            pixels_per_unit_ratio = calculated_ratio
            determined_interval_unit = db_image.scale_unit
            # pixel_interval is NOT calculated here anymore based on calc_input.interval_value
        # If no valid scale, determined_interval_unit remains 'px' and pixels_per_unit_ratio remains None.

    # 4. Prepare Coordinate Data
    points1_tuples: List[Tuple[float, float]] = []
    points2_tuples: List[Tuple[float, float]] = []
    raw_points1_list = measurement1.points if measurement1.points else []
    raw_points2_list = measurement2.points if measurement2.points else []

    try:
        if not raw_points1_list or not raw_points2_list:
            raise HTTPException(status_code=400, detail="One or both measurements lack coordinate points.")

        if not isinstance(raw_points1_list, list) or not isinstance(raw_points2_list, list):
            raise ValueError("Measurement points are not in the expected list format.")

        for p_item in raw_points1_list:
            if isinstance(p_item, dict) and 'x' in p_item and 'y' in p_item and isinstance(p_item['x'], (int, float)) and isinstance(p_item['y'], (int, float)):
                points1_tuples.append((float(p_item['x']), float(p_item['y'])))
            elif isinstance(p_item, (list, tuple)) and len(p_item) == 2 and isinstance(p_item[0], (int, float)) and isinstance(p_item[1], (int, float)):
                points1_tuples.append((float(p_item[0]), float(p_item[1])))
            else:
                raise ValueError(f"Invalid point format found in measurement {measurement1.id}: {p_item}")

        for p_item in raw_points2_list:
            if isinstance(p_item, dict) and 'x' in p_item and 'y' in p_item and isinstance(p_item['x'], (int, float)) and isinstance(p_item['y'], (int, float)):
                points2_tuples.append((float(p_item['x']), float(p_item['y'])))
            elif isinstance(p_item, (list, tuple)) and len(p_item) == 2 and isinstance(p_item[0], (int, float)) and isinstance(p_item[1], (int, float)):
                points2_tuples.append((float(p_item[0]), float(p_item[1])))
            else:
                raise ValueError(f"Invalid point format found in measurement {measurement2.id}: {p_item}")
                
    except (TypeError, ValueError, AttributeError) as e:
        raise HTTPException(status_code=500, detail=f"Error processing points for measurements {measurement1.id}, {measurement2.id}: {e}")
        
    # 5. Determine Calculation Range
    min_perp_coord_val = float('inf')
    max_perp_coord_val = float('-inf')
    all_measurement_points = points1_tuples + points2_tuples

    if not all_measurement_points:
         # This case might be hit if measurements had points, but they were invalid and lists are empty
         # Or if they were truly empty from DB.
         return IntervalRegionData(polygon_points=[], average_distance=0, unit=determined_interval_unit, individual_distances=[])


    try:
        if calc_input.direction == 'horizontal':
            for x_coord, y_coord in all_measurement_points:
                min_perp_coord_val = min(min_perp_coord_val, y_coord)
                max_perp_coord_val = max(max_perp_coord_val, y_coord)
        elif calc_input.direction == 'vertical':
            for x_coord, y_coord in all_measurement_points:
                min_perp_coord_val = min(min_perp_coord_val, x_coord)
                max_perp_coord_val = max(max_perp_coord_val, x_coord)
        else:
             raise HTTPException(status_code=400, detail="Invalid direction specified.")
             
        if min_perp_coord_val == float('inf') or max_perp_coord_val == float('-inf') or min_perp_coord_val >= max_perp_coord_val:
            # No valid sampling range, return empty/default data
            return IntervalRegionData(polygon_points=[], average_distance=0, unit=determined_interval_unit, individual_distances=[])
             
    except TypeError as e:
        raise HTTPException(status_code=500, detail="Invalid coordinate data encountered during range calculation.")

    # Calculate pixel_interval to aim for a fixed number of points (e.g., 100)
    # This logic replaces the direct use of calc_input.interval_value for determining pixel spacing.
    # We assume that if this point is reached, min_perp_coord_val < max_perp_coord_val, so sampling_range_pixels > 0.
    sampling_range_pixels = max_perp_coord_val - min_perp_coord_val
    num_target_points = 100 # Desired number of sampling points
    
    if num_target_points <= 1: # Edge case: if 1 or fewer points desired, default to 1px interval
        pixel_interval = 1.0
    else:
        required_intervals = num_target_points - 1
        calculated_interval = sampling_range_pixels / required_intervals
        
        if calculated_interval >= 1.0:
            # Enough range for num_target_points with at least 1px interval spacing
            pixel_interval = calculated_interval
        else:
            # Not enough range for num_target_points with 1px interval spacing.
            # Use 1px interval. This will result in (sampling_range_pixels + 1) points.
            pixel_interval = 1.0

    # 6. Call helper to get raw interval data
    raw_data_list = _get_raw_interval_data(
        points1_tuples=points1_tuples,
        points2_tuples=points2_tuples,
        direction=calc_input.direction,
        min_perp_coord=min_perp_coord_val,
        max_perp_coord=max_perp_coord_val,
        pixel_interval=pixel_interval,
        pixels_per_unit=pixels_per_unit_ratio,
        base_unit=determined_interval_unit 
    )
    
    if not raw_data_list:
        # Helper returned no data, meaning no valid intervals found
        return IntervalRegionData(polygon_points=[], average_distance=0, unit=determined_interval_unit, individual_distances=[])

    # 7. Process raw_data_list to generate IntervalRegionData
    all_points1_coords: List[Dict[str, float]] = []
    all_points2_coords: List[Dict[str, float]] = []
    individual_dist_values: List[float] = []
    total_distance_sum = 0.0
    final_unit = determined_interval_unit # Default to determined unit, will be updated by actual data if available

    for item in raw_data_list:
        all_points1_coords.append(item['point1'])
        all_points2_coords.append(item['point2'])
        individual_dist_values.append(item['distance'])
        total_distance_sum += item['distance']
        final_unit = item['unit'] # Assumes unit is consistent from _get_raw_interval_data

    polygon_points_combined: List[Dict[str, float]] = all_points1_coords + all_points2_coords[::-1] # p1s then p2s reversed
    
    num_distances = len(individual_dist_values)
    average_dist = (total_distance_sum / num_distances) if num_distances > 0 else 0.0
    
    return IntervalRegionData(
        polygon_points=polygon_points_combined,
        average_distance=average_dist,
        unit=final_unit,
        individual_distances=individual_dist_values
    ) 
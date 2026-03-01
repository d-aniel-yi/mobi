"""
Utility functions for measurement calculations.
"""
import math
import numpy as np
import logging
from typing import List, Dict, Optional, Any, Tuple, TypedDict
from app.db import models
from app.core.enums import MeasurementTypeEnum

logger = logging.getLogger(__name__)

# Assuming Point is defined elsewhere or use tuples/dicts
# from app.schemas.measurement import Point # Or define locally if needed
PointTuple = Tuple[float, float]
PointDict = Dict[str, float] # Like {'x': float, 'y': float}

class PointBasedMeasurementInput(TypedDict):
    points: List[PointDict]
    measurement_type: str
    # Potentially add other fields if needed for calculations like radius


def calculate_length(points: List[PointTuple]) -> float:
    """Calculates the total length of a path defined by a list of points."""
    length = 0.0
    if len(points) < 2:
        return length
    for i in range(len(points) - 1):
        p1 = points[i]
        p2 = points[i+1]
        dx = p2[0] - p1[0]
        dy = p2[1] - p1[1]
        length += math.sqrt(dx*dx + dy*dy)
    return length

def calculate_polygon_area(points: List[PointTuple]) -> float:
    """Calculates the area of a polygon using the Shoelace formula."""
    area = 0.0
    n = len(points)
    if n < 3:
        return area # Not a polygon

    j = n - 1
    for i in range(n):
        p_i = points[i]
        p_j = points[j]
        area += (p_j[0] + p_i[0]) * (p_j[1] - p_i[1])
        j = i # j is previous vertex to i

    return abs(area / 2.0)
    
def calculate_angle(points: List[PointTuple]) -> float:
    """Calculates the angle (in degrees) formed by three points (p1-p2-p3)."""
    if len(points) != 3:
        return 0.0 # Angle requires exactly 3 points

    p1, p2, p3 = points[0], points[1], points[2]
    
    # Vectors BA and BC
    vec_ba = (p1[0] - p2[0], p1[1] - p2[1])
    vec_bc = (p3[0] - p2[0], p3[1] - p2[1])

    # Dot product
    dot_product = vec_ba[0] * vec_bc[0] + vec_ba[1] * vec_bc[1]

    # Magnitudes
    mag_ba = math.sqrt(vec_ba[0]**2 + vec_ba[1]**2)
    mag_bc = math.sqrt(vec_bc[0]**2 + vec_bc[1]**2)

    # Cosine of the angle
    if mag_ba == 0 or mag_bc == 0:
        return 0.0 # Avoid division by zero if points coincide

    cos_theta = dot_product / (mag_ba * mag_bc)

    # Clamp value to [-1, 1] to avoid potential domain errors with acos due to floating point inaccuracies
    cos_theta = max(-1.0, min(1.0, cos_theta))

    # Angle in radians
    angle_rad = math.acos(cos_theta)

    # Convert to degrees
    angle_deg = math.degrees(angle_rad)

    return angle_deg

def recalculate_measurement_value(
    measurement_input: PointBasedMeasurementInput,
    scale_info: Optional[Dict[str, Any]] # Expects {"pixelsPerUnit": float, "unit": str}
) -> Dict[str, Any]:
    """
    Recalculates the value (e.g., distance, area) of a measurement based on its points
    and applies calibration if available. Matches frontend util logic.

    Args:
        measurement_input: Dictionary containing 'points' (List[Dict[str, float]]) and 'measurement_type'.
        scale_info: Optional dictionary with scale information ('pixelsPerUnit', 'unit').

    Returns:
        A dictionary containing the calculated 'value' and 'unit'.
    """
    points_dicts = measurement_input.get('points', [])
    measurement_type = measurement_input.get('measurement_type')

    if not points_dicts or not measurement_type:
        return {"value": 0.0, "unit": "px"} # Cannot calculate

    # Convert points from dicts to tuples for calculation functions
    points: List[PointTuple] = []
    try:
        for p_dict in points_dicts:
             points.append((float(p_dict['x']), float(p_dict['y'])))
    except (TypeError, KeyError, ValueError) as e:
         logger.error(f"Error converting points for recalculation: {e}")
         return {"value": 0.0, "unit": "px"} # Return default on conversion error


    calc_value_pixels = 0.0
    calc_unit = "px"

    # --- Calculate value in pixels based on type ---
    if measurement_type in ['distance', 'path', 'edge_path']:
        calc_value_pixels = calculate_length(points)
    elif measurement_type in ['area', 'polygon']:
        calc_value_pixels = calculate_polygon_area(points)
    elif measurement_type == 'angle':
         calc_value_pixels = calculate_angle(points)
         calc_unit = "degrees" # Angle unit is degrees, not affected by scale
    # TODO: Add cases for other measurement types (diameter, etc.)
    else:
        logger.warning(f"Value recalculation not implemented for type '{measurement_type}'. Returning 0.")
        calc_value_pixels = 0.0 # Default for unimplemented types

    # --- Apply Scale if available and applicable ---
    final_value = calc_value_pixels
    final_unit = calc_unit

    if scale_info and calc_unit == "px": # Only apply scale to pixel-based calculations
        pixels_per_unit = scale_info.get('pixelsPerUnit')
        unit_name = scale_info.get('unit')
        if pixels_per_unit and unit_name and pixels_per_unit > 0:
            try:
                final_value = calc_value_pixels / pixels_per_unit
                final_unit = unit_name
                logger.debug(f"Applied scale: {calc_value_pixels} px -> {final_value:.3f} {final_unit}")
            except ZeroDivisionError:
                 logger.error("Error applying scale: pixelsPerUnit is zero.")
                 # Keep pixel value if scale is invalid
                 final_value = calc_value_pixels
                 final_unit = "px"
        else:
             logger.warning("Scale info provided but invalid (pixelsPerUnit missing, <=0, or unit missing). Using pixels.")
             final_value = calc_value_pixels
             final_unit = "px"
             
    # Round the final value appropriately
    # For lengths/areas, maybe 3 decimal places? For angles, maybe 1?
    rounding_digits = 1 if final_unit == "degrees" else 3
    final_value = round(final_value, rounding_digits)

    return {"value": final_value, "unit": final_unit}

def get_measurement_value(measurement_data: models.Measurement) -> Tuple[float, str]:
    """
    Calculates the value and determines the unit based on measurement type and image scale.

    Args:
        measurement_data: The SQLAlchemy Measurement model instance.

    Returns:
        A tuple containing (calculated_value, unit_string).
    """
    points_data = measurement_data.points # This is the JSON data from DB
    measurement_type = measurement_data.measurement_type # Use correct field

    # Convert JSON points to List[Point] format
    try:
        if not points_data or not isinstance(points_data, list):
             points = [] # Handle case where points might be None or not a list
        else:
            points: List[Tuple[float, float]] = [(float(p['x']), float(p['y'])) for p in points_data]
    except (TypeError, IndexError, ValueError, KeyError) as e:
        logger.error(f"Could not parse points data for measurement {measurement_data.id}: {e}")
        return 0.0, "px" # Default to pixels if parsing fails

    value = 0.0
    unit = "px"

    # Use measurement_type for specific calculations
    if measurement_type in [MeasurementTypeEnum.DISTANCE.value, MeasurementTypeEnum.PATH.value, MeasurementTypeEnum.EDGE_PATH.value]:
        if len(points) < 2:
             value = 0.0 # Cannot calculate length without at least 2 points
        else:
            value = calculate_length(points)
        unit = "px" # Default unit is pixels

        # Apply scale if available on the image
        if measurement_data.image and measurement_data.image.scale_pixels and measurement_data.image.scale_real_world_value and measurement_data.image.scale_unit:
            # Ensure scale_pixels is positive to avoid division by zero or incorrect scaling
            if measurement_data.image.scale_pixels > 0:
                try:
                    scale_factor = measurement_data.image.scale_real_world_value / measurement_data.image.scale_pixels
                    value *= scale_factor
                    unit = measurement_data.image.scale_unit
                except ZeroDivisionError:
                    logger.warning(f"Image {measurement_data.image_id} has scale_pixels set to zero. Cannot apply scale.")
                    unit = "px" # Fallback to pixels if scale is invalid
            else:
                unit = "px"

    elif measurement_type == MeasurementTypeEnum.POLYGON.value:
        if len(points) < 3:
            value = 0.0 # Cannot calculate area without at least 3 points
        else:
            # Use Shoelace formula for polygon area
            area = 0.0
            for i in range(len(points)):
                j = (i + 1) % len(points)
                area += points[i][0] * points[j][1]
                area -= points[j][0] * points[i][1]
            value = abs(area) / 2.0
        unit = "px²" # Area unit

        # Apply scale
        if measurement_data.image and measurement_data.image.scale_pixels and measurement_data.image.scale_real_world_value and measurement_data.image.scale_unit:
            if measurement_data.image.scale_pixels > 0:
                try:
                    scale_factor = measurement_data.image.scale_real_world_value / measurement_data.image.scale_pixels
                    # Area scales with the SQUARE of the linear scale factor
                    value *= (scale_factor ** 2)
                    unit = f"{measurement_data.image.scale_unit}²"
                except ZeroDivisionError:
                    logger.warning(f"Image {measurement_data.image_id} has scale_pixels set to zero. Cannot apply scale.")
                    unit = "px²"
            else:
                 unit = "px²"

    elif measurement_type == MeasurementTypeEnum.ANGLE.value:
        if len(points) != 3:
             value = 0.0 # Angle requires exactly 3 points
        else:
            p1, p2, p3 = points # Vertex is p2
            v1 = (p1[0] - p2[0], p1[1] - p2[1]) # Vector from vertex to p1
            v2 = (p3[0] - p2[0], p3[1] - p2[1]) # Vector from vertex to p3
            dot_product = v1[0] * v2[0] + v1[1] * v2[1]
            mag_v1 = np.sqrt(v1[0]**2 + v1[1]**2)
            mag_v2 = np.sqrt(v2[0]**2 + v2[1]**2)
            if mag_v1 == 0 or mag_v2 == 0:
                 value = 0.0 # Avoid division by zero if points coincide
            else:
                cos_theta = dot_product / (mag_v1 * mag_v2)
                # Clamp value to avoid floating point errors outside [-1, 1]
                cos_theta = max(-1.0, min(1.0, cos_theta))
                angle_rad = np.arccos(cos_theta)
                value = np.degrees(angle_rad)
        unit = "°" # Angle unit

    # Add elif blocks for other measurement_type values if needed (e.g., POINT?)

    return round(value, 3), unit # Round to 3 decimal places


# --- Path Optimization Specific Utils ---

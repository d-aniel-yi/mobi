import numpy as np
from typing import List, Tuple, Optional
import logging

from .preprocess import preprocess_for_edge_finding
from .geometry_utils import bresenham_line

logger = logging.getLogger(__name__)

def project_point_onto_line(
    point: Tuple[int, int], 
    line_start: Tuple[int, int], 
    line_end: Tuple[int, int]
) -> Tuple[int, int]:
    """
    Projects a point onto the line defined by line_start and line_end.
    This prevents lateral drift by ensuring the snapped point stays on the original line direction.
    
    Args:
        point: The point to project (e.g., edge point found in corridor)
        line_start: Start of the line
        line_end: End of the line
    
    Returns:
        Projected point on the line
    """
    # Line direction vector
    line_dx = line_end[0] - line_start[0]
    line_dy = line_end[1] - line_start[1]
    
    # Vector from line start to the point
    point_dx = point[0] - line_start[0]
    point_dy = point[1] - line_start[1]
    
    # Avoid division by zero for zero-length lines
    line_length_squared = line_dx * line_dx + line_dy * line_dy
    if line_length_squared == 0:
        return line_start
    
    # Project point onto line using dot product
    projection_length = (point_dx * line_dx + point_dy * line_dy) / line_length_squared
    
    # Calculate projected point coordinates
    projected_x = line_start[0] + projection_length * line_dx
    projected_y = line_start[1] + projection_length * line_dy
    
    return (int(round(projected_x)), int(round(projected_y)))

def snap_point_along_corridor(
    start_point: Tuple[int, int],
    end_point: Tuple[int, int],
    grad_mag: np.ndarray,
    search_radius: int = 20,
    corridor_width: int = 6,
    edge_strength_threshold: float = 0.0
) -> Tuple[int, int]:
    """
    Finds the point with maximum gradient magnitude along a corridor between two points.
    At each step along the line, searches within a perpendicular box for the best edge.
    
    Args:
        start_point: Starting point (x, y)
        end_point: Target point to search toward (x, y)  
        grad_mag: Gradient magnitude image
        search_radius: Distance to search along the line
        corridor_width: Half-width of perpendicular search box at each step
        edge_strength_threshold: Minimum gradient magnitude to consider valid edge
    """
    vx = end_point[0] - start_point[0]
    vy = end_point[1] - start_point[1]
    magnitude = np.sqrt(vx**2 + vy**2)

    if magnitude == 0:
        return start_point

    # Unit vector along the line
    ux, uy = vx / magnitude, vy / magnitude
    
    # Perpendicular unit vector for corridor width
    perp_ux, perp_uy = -uy, ux

    # Get original point gradient strength for comparison
    original_grad = grad_mag[start_point[1], start_point[0]] if (
        0 <= start_point[1] < grad_mag.shape[0] and 
        0 <= start_point[0] < grad_mag.shape[1]
    ) else 0

    best_point = start_point
    max_grad = original_grad

    # Search along the line in both directions
    for direction in [1, -1]:
        for i in range(1, search_radius + 1):
            # Center point along the line
            center_x = start_point[0] + direction * ux * i
            center_y = start_point[1] + direction * uy * i
            
            # Search perpendicular corridor around this center point
            for w in range(-corridor_width, corridor_width + 1):
                px = int(round(center_x + perp_ux * w))
                py = int(round(center_y + perp_uy * w))
                
                # Check bounds
                if 0 <= py < grad_mag.shape[0] and 0 <= px < grad_mag.shape[1]:
                    if grad_mag[py, px] > max_grad:
                        max_grad = grad_mag[py, px]
                        best_point = (px, py)

    # Apply threshold logic
    if max_grad < edge_strength_threshold:
        logger.info(f"[Edge Snap] Edge strength {max_grad:.3f} below threshold {edge_strength_threshold:.3f}, keeping original point")
        return start_point
    
    # Only move if we found a significantly better edge
    improvement_threshold = 1.2  # Require 20% improvement over original
    if max_grad < original_grad * improvement_threshold:
        logger.info(f"[Edge Snap] Insufficient improvement {max_grad:.3f} vs {original_grad:.3f}, keeping original point")
        return start_point
    
    logger.info(f"[Edge Snap] Found strong edge {max_grad:.3f} (improvement: {max_grad/original_grad:.2f}x), moving point")
    
    # Project the best edge point back onto the original line direction to prevent lateral drift
    if best_point != start_point:
        projected_point = project_point_onto_line(best_point, start_point, end_point)
        logger.info(f"[Edge Snap] Projecting edge point {best_point} onto line → {projected_point}")
        return projected_point
    
    return best_point


def snap_point_along_vector(
    start_point: Tuple[int, int],
    end_point: Tuple[int, int],
    grad_mag: np.ndarray,
    search_radius: int = 20,
    edge_strength_threshold: float = 0.0
) -> Tuple[int, int]:
    """
    Finds the point with the maximum gradient magnitude along a corridor
    between start_point and end_point. Uses corridor-based search for
    noise immunity while maintaining directional constraint.
    """
    # Use corridor-based search with a reasonable width
    corridor_width = max(2, min(8, search_radius // 3))  # Adaptive width
    return snap_point_along_corridor(start_point, end_point, grad_mag, search_radius, corridor_width, edge_strength_threshold)

def snap_endpoints_to_edges(
    image_id: int,
    control_points: List[Tuple[int, int]],
    grayscale_image: np.ndarray,
    **kwargs,
) -> Optional[List[Tuple[int, int]]]:
    if len(control_points) != 2:
        logger.error("snap_endpoints_to_edges requires exactly two control points.")
        return None

    p1, p2 = control_points
    p1_int = (int(round(p1[0])), int(round(p1[1])))
    p2_int = (int(round(p2[0])), int(round(p2[1])))

    # Extract parameters from kwargs, with default values
    search_radius = kwargs.get("search_radius", 20)
    edge_strength_threshold = kwargs.get("edge_strength_threshold", 0.0)
    points_to_resnap = kwargs.get("points_to_resnap", None)
    corridor_width = max(2, min(8, search_radius // 3))
    logger.info(f"[snap_endpoints_to_edges] Using search_radius: {search_radius}, corridor_width: {corridor_width}, edge_strength_threshold: {edge_strength_threshold}, points_to_resnap: {points_to_resnap}")
    
    grad_mag, _ = preprocess_for_edge_finding(
        grayscale_image,
        image_id=image_id,
        gaussian_sigma=kwargs.get("gaussian_sigma", 1.0),
        edge_method=kwargs.get("edge_method", "sobel"),
    )

    # Determine which points to actually resnap
    if points_to_resnap is None:
        # Default behavior - resnap all points
        points_to_process = [0, 1]
        logger.info("[snap_endpoints_to_edges] No selective resnapping specified - will resnap all points")
    else:
        # Selective resnapping - only process specified point indices
        points_to_process = [i for i in points_to_resnap if 0 <= i <= 1]
        logger.info(f"[snap_endpoints_to_edges] Selective resnapping - will resnap points: {points_to_process}")

    # Start with original points
    snapped_p1 = p1_int
    snapped_p2 = p2_int

    # Selectively resnap only specified points
    if 0 in points_to_process:
        snapped_p1 = snap_point_along_vector(p1_int, p2_int, grad_mag, search_radius=search_radius, edge_strength_threshold=edge_strength_threshold)
        logger.info(f"[snap_endpoints_to_edges] Resnapped point 0: {p1_int} -> {snapped_p1}")
    else:
        logger.info(f"[snap_endpoints_to_edges] Keeping point 0 unchanged: {p1_int}")

    if 1 in points_to_process:
        snapped_p2 = snap_point_along_vector(p2_int, p1_int, grad_mag, search_radius=search_radius, edge_strength_threshold=edge_strength_threshold)
        logger.info(f"[snap_endpoints_to_edges] Resnapped point 1: {p2_int} -> {snapped_p2}")
    else:
        logger.info(f"[snap_endpoints_to_edges] Keeping point 1 unchanged: {p2_int}")
    
    logger.info(f"[snap_endpoints_to_edges] Final result: [{snapped_p1}, {snapped_p2}]")
    return [snapped_p1, snapped_p2]

from __future__ import annotations
"""Geometry‐centric helpers shared across the edge‑pathfinder package.

This module is **pure math** – it should never import cv2, logging, or the
larger application context. Keeping it dependency‑free makes it easy to test.
"""
from typing import List, Tuple
import numpy as np
import math # Added for rotation calculation

Point = Tuple[float, float]
PointInt = Tuple[int, int]

__all__ = [
    "Point",
    "PointInt",
    "linear_interpolate",
    "smooth_path",
    "euclidean",
    "calculate_rotation_params",
    "bresenham_line",
]

def euclidean(p1: Point, p2: Point) -> float:
    """Return Euclidean distance between two 2‑D points (floats)."""
    return float(np.hypot(p1[0] - p2[0], p1[1] - p2[1]))

# ---------------------------------------------------------------------------
# Interpolation & smoothing helpers
# ---------------------------------------------------------------------------

def linear_interpolate(p1: Point, p2: Point, num_points: int) -> List[Point]:
    """Inclusive linear interpolation between *p1* and *p2*.

    Parameters
    ----------
    p1, p2
        End‑points *(x, y)* in floating‑point image coordinates.
    num_points
        Number of points to generate **including** the endpoints. When
        *num_points* < 2, the behaviour matches the original implementation
        (returns `[p1]` or `[p1, p2]`).
    """
    if num_points < 1:
        return []
    if num_points == 1 or np.allclose(p1, p2):
        return [p1]

    p1_arr, p2_arr = np.asarray(p1, dtype=float), np.asarray(p2, dtype=float)
    t_vals = np.linspace(0.0, 1.0, num_points)
    pts = [(float(p1_arr[0] + t * (p2_arr[0] - p1_arr[0])),
             float(p1_arr[1] + t * (p2_arr[1] - p1_arr[1]))) for t in t_vals]
    # Drop near‑duplicates that can appear with num_points==2 and equal points
    dedup: List[Point] = []
    for pt in pts:
        if not dedup or not np.allclose(dedup[-1], pt, atol=1e-6):
            dedup.append(pt)
    return dedup


def smooth_path(path: List[Point], sigma: float) -> List[Point]:
    """Gaussian‑smooth *path* while keeping endpoints largely unchanged.

    For *sigma* ≤ 0 or |path| < 3, the function returns the original list.
    """
    if sigma <= 0 or len(path) < 3:
        return path

    arr = np.asarray(path, dtype=float)
    from scipy.ndimage import gaussian_filter1d  # local import to avoid hard dep

    xs = gaussian_filter1d(arr[:, 0], sigma=sigma, mode="mirror")
    ys = gaussian_filter1d(arr[:, 1], sigma=sigma, mode="mirror")

    smoothed: List[Point] = []
    for x, y in zip(xs, ys):
        pt = (float(x), float(y))
        if not smoothed or not np.allclose(smoothed[-1], pt, atol=1e-6):
            smoothed.append(pt)
    return smoothed

# --- ADDED from optimizers.py ---
def _snap_control_points(
    points: List[PointInt],
    edge_map: np.ndarray,
    pixel_radius: int,
    sigma: float,
) -> List[PointInt]:
    """Move *intermediate* points toward the nearest high‑gradient pixel."""
    if pixel_radius <= 0 or len(points) < 3:
        return points

    h, w = edge_map.shape
    out = points.copy()
    for idx, (px, py) in enumerate(points):
        # Define ROI correctly, respecting image boundaries
        y0, y1 = max(0, py - pixel_radius), min(h, py + pixel_radius + 1)
        x0, x1 = max(0, px - pixel_radius), min(w, px + pixel_radius + 1)
        
        # Ensure ROI is valid
        if y1 <= y0 or x1 <= x0:
            continue # Skip if the ROI is empty or invalid
            
        sub = edge_map[y0:y1, x0:x1]
        if sub.size == 0:
            continue # Should not happen with the check above, but be safe
            
        # Calculate relative coordinates within the sub-region
        ry, rx = np.indices(sub.shape)
        # Center coordinates relative to the sub-region's origin (y0, x0)
        orig_rel_y = py - y0
        orig_rel_x = px - x0
        
        # Calculate squared distance from the original point within the sub-region
        dy = ry - orig_rel_y
        dx = rx - orig_rel_x
        dist2 = dy ** 2 + dx ** 2
        
        # Calculate Gaussian weights, avoid division by zero if sigma is tiny
        if sigma > 1e-6:
            weight = np.exp(-dist2 / (2 * sigma ** 2))
        else:
            # If sigma is near zero, only consider the exact original point
            weight = np.zeros_like(sub)
            if 0 <= orig_rel_y < sub.shape[0] and 0 <= orig_rel_x < sub.shape[1]:
                 weight[orig_rel_y, orig_rel_x] = 1.0
            else: # Original point was outside the valid sub-region somehow? Skip.
                 continue
                 
        # Combined score: edge strength * distance weight
        score = sub * weight
        
        # Find the index of the maximum score within the sub-region
        # Using argmax on the flattened array and unravel_index is robust
        max_flat_idx = int(score.argmax())
        iy, ix = np.unravel_index(max_flat_idx, score.shape)
        
        # Convert the best relative coordinates back to global image coordinates
        best_x = x0 + ix
        best_y = y0 + iy
        
        # Update the point in the output list
        out[idx] = (int(best_x), int(best_y))
        
    return out

# --- Coordinate Scaling Helpers ---

def scale_point(point: PointInt, factor: float) -> PointInt:
    """Scale integer point coordinates by a factor and round."""
    return (int(round(point[0] * factor)), int(round(point[1] * factor)))

def scale_point_list(points: List[PointInt], factor: float) -> List[PointInt]:
    """Scale a list of integer points."""
    return [scale_point(p, factor) for p in points]

# --- Path Corridor Helper ---

def get_path_corridor_bbox(path: List[PointInt], corridor_width_px: int, max_height: int, max_width: int) -> Tuple[int, int, int, int]:
    """Calculate the bounding box (min_y, min_x, max_y, max_x) for a corridor around a path.

    Args:
        path: List of (x, y) integer points.
        corridor_width_px: Desired width of the corridor around the path.
        max_height: Maximum height of the image bounds.
        max_width: Maximum width of the image bounds.

    Returns:
        Tuple[int, int, int, int]: (min_y, min_x, max_y, max_x) clamped to image bounds.
    """
    if not path:
        return (0, 0, max_height, max_width) # Default to full image if no path?

    half_width = corridor_width_px // 2
    path_arr = np.array(path, dtype=int)

    # Find min/max coordinates of the path itself
    min_x, min_y = path_arr.min(axis=0)
    max_x, max_y = path_arr.max(axis=0)

    # Expand by corridor half-width and clamp to image bounds
    clamped_min_y = max(0, min_y - half_width)
    clamped_min_x = max(0, min_x - half_width)
    clamped_max_y = min(max_height, max_y + half_width + 1) # +1 for slicing
    clamped_max_x = min(max_width, max_x + half_width + 1) # +1 for slicing

    # Ensure min <= max after clamping (use clamped variable names)
    final_max_y = max(clamped_min_y + 1, clamped_max_y)
    final_max_x = max(clamped_min_x + 1, clamped_max_x)
    
    return clamped_min_y, clamped_min_x, final_max_y, final_max_x

# --- Rotation Helper ---

def calculate_rotation_params(
    orig_w: int,
    orig_h: int,
    target_angle: float
) -> Tuple[Tuple[int, int], np.ndarray]:
    """
    Calculates the final dimensions and transformation matrix for rotation.

    Args:
        orig_w: Original width.
        orig_h: Original height.
        target_angle: Target rotation angle in degrees (-180 to 180).

    Returns:
        A tuple containing:
          - (final_width, final_height): Dimensions of the bounding box.
          - M: The 2x3 affine transformation matrix for cv2.warpAffine.
    """
    # Determine Final Output Dimensions
    tolerance = 0.01
    final_w, final_h = orig_w, orig_h

    # Check for 0/180 or 90/270 degree rotations for exact dimensions
    if math.isclose(target_angle % 180, 0, abs_tol=tolerance):
        final_w = orig_w
        final_h = orig_h
    elif math.isclose(abs(target_angle % 180), 90, abs_tol=tolerance):
        final_w = orig_h
        final_h = orig_w
    else:
        # General case: calculate bounding box
        # Use radians for trig functions
        angle_rad = math.radians(target_angle)
        cos_a = abs(math.cos(angle_rad))
        sin_a = abs(math.sin(angle_rad))
        # Calculate the dimensions of the bounding box
        new_w_f = orig_w * cos_a + orig_h * sin_a
        new_h_f = orig_w * sin_a + orig_h * cos_a
        final_w = int(round(new_w_f))
        final_h = int(round(new_h_f))

    # Calculate the rotation matrix (using degrees for cv2 function)
    # Center of the *original* image
    center = (orig_w / 2.0, orig_h / 2.0)
    
    # Get the rotation matrix (without translation adjustment yet)
    # Note: Requires OpenCV (cv2) which violates the pure math goal.
    # We might need to calculate this manually if we want to avoid cv2 here.
    # Let's calculate manually to keep geometry_utils pure math + numpy.
    angle_rad = math.radians(target_angle)
    cos_a = math.cos(angle_rad)
    sin_a = math.sin(angle_rad)
    
    alpha = cos_a
    beta = sin_a
    
    # Rotation matrix components
    m00 = alpha
    m01 = beta
    m10 = -beta
    m11 = alpha

    # Calculate translation adjustment to keep center
    # Point (0,0) will move to (tx, ty) after rotation around center
    # tx = center_x - center_x * cos_a + center_y * sin_a
    # ty = center_y - center_x * sin_a - center_y * cos_a 
    # We need to translate by (final_w/2 - center_x_rotated, final_h/2 - center_y_rotated)
    # where center_x_rotated = center_x * cos_a - center_y * sin_a
    #       center_y_rotated = center_x * sin_a + center_y * cos_a
    
    # Simplified translation adjustment based on OpenCV's getRotationMatrix2D logic:
    # M[0, 2] = (1 - alpha) * center.x - beta * center.y
    # M[1, 2] = beta * center.x + (1 - alpha) * center.y
    m02 = (1 - alpha) * center[0] - beta * center[1]
    m12 = beta * center[0] + (1 - alpha) * center[1]
    
    # Further adjust for the new bounding box size difference
    m02 += (final_w / 2.0) - center[0]
    m12 += (final_h / 2.0) - center[1]

    # Construct the 2x3 matrix
    M = np.array([
        [m00, m01, m02],
        [m10, m11, m12]
    ], dtype=np.float64)

    return (final_w, final_h), M

def bresenham_line(p1: PointInt, p2: PointInt) -> List[PointInt]:
    """Generate all integer points on a line between p1 and p2 using Bresenham's algorithm."""
    x0, y0 = p1
    x1, y1 = p2
    points: List[PointInt] = []
    dx = abs(x1 - x0)
    dy = -abs(y1 - y0)
    sx = 1 if x0 < x1 else -1
    sy = 1 if y0 < y1 else -1
    err = dx + dy
    
    while True:
        points.append((x0, y0))
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0 += sx
        if e2 <= dx:
            err += dx
            y0 += sy
            
    return points

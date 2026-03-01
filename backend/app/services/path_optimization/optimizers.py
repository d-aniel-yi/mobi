from __future__ import annotations
"""High‑level public API: optimise open paths and closed polygon perimeters.

This module orchestrates preprocessing, snapping, subdivision and the
underlying pixel‑graph search from `graph_algo`.  Both *open* and *closed*
use‑cases share the same helpers so you only have to keep one mental model.

*Debug output* is routed through `debug_vis.get_debug_drawer()`.  Pass a
`debug_dir` path to any public function and png artefacts will be written;
otherwise debugging is silently disabled.
"""

from pathlib import Path
from typing import Callable, List, Tuple, Optional
import logging
import numpy as np
import cv2

from .geometry_utils import (
    Point,
    PointInt,
    linear_interpolate,
    smooth_path,
    euclidean,
    _snap_control_points,
    scale_point_list,
    get_path_corridor_bbox,
)
from .preprocess import preprocess_for_edge_finding
from .graph_algo import dijkstra_shortest_path, astar_shortest_path
from .debug_vis import get_debug_drawer

LOGGER = logging.getLogger(__name__)

DebugFn = Callable[[str, dict], None]

# ---------------------------------------------------------------------------
# Local helpers (kept private to limit file explosion)
# ---------------------------------------------------------------------------

# pixel‑graph search wrapper ---------------------------------------------------

def _optimise_segment(
    a: PointInt,
    b: PointInt,
    *,
    edge_map: np.ndarray,
    base_cost: float,
    use_astar: bool,
    roi_margin_px: int,
    debug: Optional[DebugFn] = None,
    base_debug_image: Optional[np.ndarray] = None,
) -> List[PointInt]:
    """Return optimal pixel path from *a* to *b* inclusive (global coords)."""
    h, w = edge_map.shape
    min_x, max_x = sorted([a[0], b[0]])
    min_y, max_y = sorted([a[1], b[1]])
    min_x = max(0, min_x - roi_margin_px)
    min_y = max(0, min_y - roi_margin_px)
    max_x = min(w, max_x + roi_margin_px)
    max_y = min(h, max_y + roi_margin_px)

    roi = edge_map[min_y:max_y, min_x:max_x]
    start_roi = (a[1] - min_y, a[0] - min_x)
    end_roi = (b[1] - min_y, b[0] - min_x)

    if use_astar:
        seg, _ = astar_shortest_path(roi, start_roi, end_roi, base_cost)
    else:
        seg, _ = dijkstra_shortest_path(roi, start_roi, end_roi, base_cost)

    seg_global = [(x + min_x, y + min_y) for y, x in seg]


    return seg_global


# deduplicate consecutive duplicates ------------------------------------------

def _dedup(seq: List[PointInt]):
    out: List[PointInt] = []
    for p in seq:
        if not out or p != out[-1]:
            out.append(p)
    return out


# ---------------------------------------------------------------------------
# Public entry‑points
# ---------------------------------------------------------------------------

def optimize_path_graph_search(
    image_id: int | str,
    control_points: List[Point],
    grayscale_image: np.ndarray,
    *,
    use_astar: bool = False,
    graph_base_cost: float = 1.0,
    subdivision_threshold_px: int = 75,
    gaussian_sigma: float = 1.0,
    snap_radius_percent: float = 1.0,
    snap_falloff_factor: float = 0.33,
    post_smoothing_sigma: float = 0.0,
    use_pyramid: bool = True,
    pyramid_corridor_width_px: int = 20,
    debug_image_dir: Optional[str] = None,
) -> List[dict]:
    """Optimise a *poly‑line* through user supplied control points."""
    debug_path = Path(debug_image_dir) if debug_image_dir else None
    path_px = _optimise_generic(
        image_id,
        control_points,
        grayscale_image,
        closed=False,
        use_astar=use_astar,
        base_cost=graph_base_cost,
        subdivision_px=subdivision_threshold_px,
        gaussian_sigma=gaussian_sigma,
        snap_radius_percent=snap_radius_percent,
        snap_falloff=snap_falloff_factor,
        post_smoothing_sigma=post_smoothing_sigma,
        use_pyramid=use_pyramid,
        pyramid_corridor_width_px=pyramid_corridor_width_px,
        debug_dir=debug_path,
    )
    return [{"x": int(x), "y": int(y)} for x, y in path_px]


def optimize_polygon_edges(
    image_id: int | str,
    vertices: List[Point],
    grayscale_image: np.ndarray,
    *,
    use_astar: bool = False,
    graph_base_cost: float = 1.0,
    subdivision_threshold_px: int = 75,
    gaussian_sigma: float = 1.0,
    snap_radius_percent: float = 1.0,
    snap_falloff_factor: float = 0.33,
    post_smoothing_sigma: float = 1.0,
    use_pyramid: bool = True,
    pyramid_corridor_width_px: int = 20,
    debug_image_dir: Optional[str] = None,
) -> List[dict]:
    """Optimise a *closed* polygon perimeter."""
    debug_path = Path(debug_image_dir) if debug_image_dir else None
    path_px = _optimise_generic(
        image_id,
        vertices,
        grayscale_image,
        closed=True,
        use_astar=use_astar,
        base_cost=graph_base_cost,
        subdivision_px=subdivision_threshold_px,
        gaussian_sigma=gaussian_sigma,
        snap_radius_percent=snap_radius_percent,
        snap_falloff=snap_falloff_factor,
        post_smoothing_sigma=post_smoothing_sigma,
        use_pyramid=use_pyramid,
        pyramid_corridor_width_px=pyramid_corridor_width_px,
        debug_dir=debug_path,
    )
    return [{"x": int(x), "y": int(y)} for x, y in path_px]


# ---------------------------------------------------------------------------
# Shared generic worker
# ---------------------------------------------------------------------------

def _optimise_generic(
    image_id: int | str,
    pts_in: List[Point],
    grayscale_image: np.ndarray,
    *,
    closed: bool,
    use_astar: bool,
    base_cost: float,
    subdivision_px: int,
    gaussian_sigma: float,
    snap_radius_percent: float,
    snap_falloff: float,
    post_smoothing_sigma: float,
    use_pyramid: bool,
    pyramid_corridor_width_px: int,
    debug_dir: Optional[Path],
) -> List[PointInt]:
    if closed and len(pts_in) < 3:
        raise ValueError("closed polygons need ≥3 vertices")
    if not closed and len(pts_in) < 2:
        raise ValueError("open path needs ≥2 control points")

    h, w = grayscale_image.shape
    final_perimeter_points: List[PointInt] = [] # Initialize early

    # --- Initial Preprocessing (Always run for Level 0) ---
    edge_map, _ = preprocess_for_edge_finding(
        grayscale_image,
        image_id=image_id, # Base image ID for Level 0
        gaussian_sigma=gaussian_sigma,
        # Pass other relevant params if preprocess signature changes
        debug_dir=debug_dir,
    )
    if edge_map is None: # Preprocessing failed catastrophically
        LOGGER.error(f"Initial preprocessing failed for image {image_id}. Cannot proceed.")
        return []

    debug = get_debug_drawer(debug_dir is not None, debug_dir or Path("."))
    debug_overlay_paths = None
    if debug:
        try:
            overlay_base = cv2.normalize(grayscale_image, None, 0, 255, cv2.NORM_MINMAX, dtype=cv2.CV_8U)
            debug_overlay_paths = cv2.cvtColor(overlay_base, cv2.COLOR_GRAY2BGR)
        except Exception as e:
            LOGGER.error(f"Could not create base debug overlay: {e}")

    # --- Initial Snapping (Always run on Level 0 edge map) ---
    snap_px = int(round(min(h, w) * (snap_radius_percent / 100)))
    snap_sigma = max(0.1, snap_px * snap_falloff)
    pts_int: List[PointInt] = [(int(round(x)), int(round(y))) for x, y in pts_in]
    pts_snapped_initial = pts_int.copy()
    if snap_px > 0:
        LOGGER.debug(f"Performing initial snap on Level 0 (radius={snap_px}px, sigma={snap_sigma:.2f}px)")
        pts_snapped_initial = _snap_control_points(pts_int, edge_map, snap_px, snap_sigma)

    # Debug: Snap overlay (based on initial Level 0 snap)
    if debug and snap_px > 0 and debug_overlay_paths is not None:
        snap_vis = debug_overlay_paths.copy() # Draw on a copy
        try:
            for i in range(len(pts_int)): # Iterate using original length
                original_point = pts_int[i]
                # Use snapped points if snapping occurred, otherwise original
                snapped_point = pts_snapped_initial[i] if i < len(pts_snapped_initial) else original_point
                # Draw snap radius circle
                cv2.circle(snap_vis, original_point, snap_px, (0, 255, 255), 1)
                # Draw original point marker (Red Dot)
                cv2.circle(snap_vis, original_point, 3, (0, 0, 255), -1)
                # Draw snapped point marker if it moved (Green Crosshair)
                if original_point != snapped_point:
                    cv2.drawMarker(snap_vis, snapped_point, (0, 255, 0), cv2.MARKER_CROSS, 10, 1)
        except Exception as e:
            LOGGER.error(f"Failed to generate snap debug visualization: {e}")

    # --- Determine Pyramid Levels & Prepare Data ---
    TARGET_PYRAMID_DIM = 1536 # Target dimension for the lowest resolution level
    max_dim = max(h, w)
    calculated_levels = 0
    current_dim = max_dim
    while current_dim > TARGET_PYRAMID_DIM and calculated_levels < 5: # Add a safety limit (e.g., max 5 levels)
        current_dim /= 2
        calculated_levels += 1
    LOGGER.info(f"Image size ({w}x{h}), automatically determined pyramid levels: {calculated_levels}")

    pyramid_images = [grayscale_image]
    pyramid_edge_maps = [edge_map]
    pyramid_scales = [1.0]
    pyramid_failed = False
    pyramid_fallback_triggered = False # Track if we intended pyramid but failed

    if use_pyramid and calculated_levels > 0: # Check calculated_levels now
        LOGGER.info(f"Attempting Image Pyramid ({calculated_levels} levels) optimization strategy.")
        current_image = grayscale_image
        current_scale = 1.0
        # Use the calculated levels in the loop
        for level in range(calculated_levels):
            if current_image is None or min(current_image.shape) < 20:
                LOGGER.warning(f"  Image too small or invalid at level {level}. Stopping pyramid generation.")
                pyramid_failed = True
                break
            try:
                if current_image.dtype != np.uint8:
                    img_to_downscale = cv2.normalize(current_image, None, 0, 255, cv2.NORM_MINMAX, dtype=cv2.CV_8U)
                else:
                    img_to_downscale = current_image
                downscaled_image = cv2.pyrDown(img_to_downscale)
                next_scale = current_scale / 2.0
                
                if min(downscaled_image.shape) < 10:
                    LOGGER.warning(f"  Image dimension too small at level {level + 1}. Stopping pyramid generation.")
                    pyramid_failed = True
                    break
                    
                level_image_id = f"{image_id}_lvl{level+1}"
                level_edge_map, _ = preprocess_for_edge_finding(
                    grayscale=downscaled_image,
                    image_id=level_image_id,
                    gaussian_sigma=gaussian_sigma, 
                    debug_dir=debug_dir,
                )
                if level_edge_map is None:
                    LOGGER.error(f"  Failed to preprocess pyramid level {level + 1}. Stopping pyramid generation.")
                    pyramid_failed = True
                    break
                
                LOGGER.info(f"  Generated pyramid level {level + 1}, scale={next_scale}, size={downscaled_image.shape[::-1]}")
                pyramid_images.append(downscaled_image)
                pyramid_scales.append(next_scale)
                pyramid_edge_maps.append(level_edge_map)
                current_image = downscaled_image
                current_scale = next_scale
            except Exception as e:
                LOGGER.error(f"  Error processing pyramid level {level + 1}: {e}", exc_info=True)
                pyramid_failed = True
                break
        
        num_actual_levels = len(pyramid_images)
        if pyramid_failed or num_actual_levels <= 1:
            LOGGER.warning("Pyramid generation failed or resulted in <= 1 level. Will use standard optimization (Level 0).")
            pyramid_fallback_triggered = True # Mark that we intended pyramid but couldn't
        else:
             LOGGER.info(f"Successfully generated {num_actual_levels - 1} pyramid levels.")
    else:
        # If use_pyramid is False or pyramid_levels is 0
        num_actual_levels = 1
        LOGGER.info("Pyramid optimization not requested or levels=0. Using standard optimization (Level 0).")

    # --- Determine Start Level and Strategy ---
    start_level: int
    # Use calculated_levels to determine if pyramid strategy is viable
    if use_pyramid and calculated_levels > 0 and not pyramid_failed and num_actual_levels > 1:
        start_level = num_actual_levels - 1
        LOGGER.info(f"Starting pyramid optimization at Level {start_level} (scale {pyramid_scales[start_level]:.3f}).")
    else:
        start_level = 0
        # Ensure data lists only contain Level 0 data if not using pyramid
        pyramid_images = [pyramid_images[0]]
        pyramid_edge_maps = [pyramid_edge_maps[0]]
        pyramid_scales = [pyramid_scales[0]]
        if pyramid_fallback_triggered:
             LOGGER.info("Falling back to standard optimization (Level 0) after pyramid failure.")
        else:
             # This covers cases where use_pyramid=False or levels=0 initially
             LOGGER.info("Executing standard optimization (Level 0).")

    # --- Initial Pathfinding (at start_level) --- 
    # This block now replaces the old "Coarse Pathfinding" and the main part of the old "Standard Optimization"
    LOGGER.info(f"Starting initial pathfinding on level {start_level}...")
    current_path: List[PointInt] = [] # Path being built/refined
    
    start_level_scale = pyramid_scales[start_level]
    start_level_edge_map = pyramid_edge_maps[start_level]
    h_start, w_start = start_level_edge_map.shape

    # Scale the initially snapped points (or original if no snap) to the start_level resolution
    initial_control_points_scaled = scale_point_list(pts_snapped_initial, start_level_scale)
    initial_control_points_scaled = [
        (max(0, min(w_start - 1, p[0])), max(0, min(h_start - 1, p[1])))
        for p in initial_control_points_scaled
    ]
    initial_control_points_scaled = _dedup(initial_control_points_scaled)

    if len(initial_control_points_scaled) < (3 if closed else 2):
        LOGGER.error(f"Insufficient unique control points after scaling for start level {start_level}. Cannot proceed.")
        return []
        
    LOGGER.debug(f"Scaled control points for level {start_level}: {initial_control_points_scaled}")

    # Snap scaled control points on start_level edge map (if applicable)
    # Note: We use pts_snapped_initial as the base for scaling, but snap again on the target level map
    snap_px_start = 0
    snap_sigma_start = 0.0
    if snap_radius_percent > 0:
        snap_px_start = int(round(min(h_start, w_start) * (snap_radius_percent / 100)))
        snap_sigma_start = max(0.1, snap_px_start * snap_falloff)
        
    path_start_pts = initial_control_points_scaled
    if snap_px_start > 0:
        LOGGER.debug(f"Snapping points on level {start_level} (radius={snap_px_start}px, sigma={snap_sigma_start:.2f}px)")
        path_start_pts = _snap_control_points(
            initial_control_points_scaled, 
            start_level_edge_map, 
            snap_px_start, 
            snap_sigma_start
        )
        # <<< ADDED: Draw intermediate snap points on debug overlay >>>
        if debug and 'snap_vis' in locals() and snap_vis is not None:
            try:
                scale_back = 1.0 / start_level_scale
                for pre_snap, post_snap in zip(initial_control_points_scaled, path_start_pts):
                    pre_snap_l0 = (int(round(pre_snap[0] * scale_back)), int(round(pre_snap[1] * scale_back)))
                    post_snap_l0 = (int(round(post_snap[0] * scale_back)), int(round(post_snap[1] * scale_back)))
                    cv2.circle(snap_vis, pre_snap_l0, 3, (255, 128, 0), -1) # Blue circle pre-snap
                    if pre_snap_l0 != post_snap_l0:
                        cv2.drawMarker(snap_vis, post_snap_l0, (255, 255, 0), cv2.MARKER_CROSS, 8, 1) # Cyan cross post-snap
            except Exception as e:
                LOGGER.error(f"Failed to draw intermediate snap debug points (Lvl {start_level}): {e}")
        # <<< END ADDED >>>
    else:
        inter_pts_start = [a_start, b_start]

    # Process segments on start_level edge map
    segments_initial: List[Tuple[PointInt, PointInt]] = list(zip(path_start_pts[:-1], path_start_pts[1:]))
    if closed:
        segments_initial.append((path_start_pts[-1], path_start_pts[0]))
        
    roi_margin_px_start = max(10, int(0.01 * max(h_start, w_start)))
    start_level_base_image_debug = None
    if debug and start_level < len(pyramid_images):
        try:
             start_level_img_norm = cv2.normalize(pyramid_images[start_level], None, 0, 255, cv2.NORM_MINMAX, dtype=cv2.CV_8U)
             start_level_base_image_debug = cv2.cvtColor(start_level_img_norm, cv2.COLOR_GRAY2BGR)
        except Exception as e:
             LOGGER.warning(f"Could not create base debug image for level {start_level}: {e}")

    for a_start, b_start in segments_initial:
        dist_start = euclidean(a_start, b_start)
        subdivision_threshold_scaled = subdivision_px * start_level_scale
        
        inter_pts_start: List[PointInt]
        if subdivision_px > 0 and dist_start > subdivision_threshold_scaled:
            LOGGER.debug(f"  Subdividing initial segment ({dist_start:.1f}px > {subdivision_threshold_scaled:.1f}px)")
            n_start = max(2, int(round(dist_start / subdivision_threshold_scaled))) + 1
            a_start_f = (float(a_start[0]), float(a_start[1]))
            b_start_f = (float(b_start[0]), float(b_start[1]))
            inter_pts_start_f = linear_interpolate(a_start_f, b_start_f, n_start)
            inter_pts_start = [(int(round(p[0])), int(round(p[1]))) for p in inter_pts_start_f]
            inter_pts_start = [(max(0, min(w_start-1, p[0])), max(0, min(h_start-1, p[1]))) for p in inter_pts_start]
            # Store pre-snap points for debug visualization
            inter_pts_start_pre_snap = inter_pts_start.copy()
            # Snap the interpolated points
            if snap_px_start > 0:
                LOGGER.debug(f"    Snapping {len(inter_pts_start)} interpolated points on level {start_level}")
                inter_pts_start = _snap_control_points(
                    inter_pts_start, 
                    start_level_edge_map, 
                    snap_px_start, 
                    snap_sigma_start
                )
                # <<< ADDED: Draw intermediate snap points on debug overlay >>>
                if debug and 'snap_vis' in locals() and snap_vis is not None:
                    try:
                        scale_back = 1.0 / start_level_scale
                        for pre_snap, post_snap in zip(inter_pts_start_pre_snap, inter_pts_start):
                            pre_snap_l0 = (int(round(pre_snap[0] * scale_back)), int(round(pre_snap[1] * scale_back)))
                            post_snap_l0 = (int(round(post_snap[0] * scale_back)), int(round(post_snap[1] * scale_back)))
                            cv2.circle(snap_vis, pre_snap_l0, 3, (255, 128, 0), -1) # Blue circle pre-snap
                            if pre_snap_l0 != post_snap_l0:
                                cv2.drawMarker(snap_vis, post_snap_l0, (255, 255, 0), cv2.MARKER_CROSS, 8, 1) # Cyan cross post-snap
                    except Exception as e:
                        LOGGER.error(f"Failed to draw intermediate snap debug points (Lvl {start_level}): {e}")
                # <<< END ADDED >>>
        else:
            # No subdivision occurred for this segment
            inter_pts_start = [a_start, b_start]

        # Optimize between points (original or snapped interpolated)
        for s_start, e_start in zip(inter_pts_start[:-1], inter_pts_start[1:]):
            seg_start = _optimise_segment(
                s_start, e_start,
                edge_map=start_level_edge_map, 
                base_cost=base_cost,
                use_astar=use_astar,
                roi_margin_px=roi_margin_px_start,
                debug=debug,
                base_debug_image=start_level_base_image_debug
            )
            if not current_path:
                current_path.extend(seg_start)
            else:
                if seg_start and current_path[-1] == seg_start[0]:
                    current_path.extend(seg_start[1:])
                elif seg_start:
                    current_path.extend(seg_start)
                    
    current_path = _dedup(current_path)
    if closed and current_path and current_path[0] != current_path[-1]:
        current_path.append(current_path[0])
        
    if not current_path:
        LOGGER.error(f"Initial pathfinding (Level {start_level}) resulted in empty path. Cannot proceed.")
        return []
        
    LOGGER.info(f"Initial path found at Level {start_level} with {len(current_path)} points.")
    # --- END Initial Pathfinding ---

    # --- Refinement Loop (from start_level - 1 down to 0) ---
    # If start_level was 0, range will be empty and this loop is skipped
    for level in range(start_level - 1, -1, -1):
        LOGGER.info(f"Refining path on level {level} (scale={pyramid_scales[level]})...")
        
        # 7.1 Upscale path from previous level
        scale_factor = pyramid_scales[level] / pyramid_scales[level + 1] # Should be 2.0
        upscaled_path = scale_point_list(current_path, scale_factor)
        
        current_edge_map = pyramid_edge_maps[level]
        h_curr, w_curr = current_edge_map.shape
        
        upscaled_path = [(max(0, min(w_curr - 1, p[0])), max(0, min(h_curr - 1, p[1]))) for p in upscaled_path]
        upscaled_path = _dedup(upscaled_path)
        
        if not upscaled_path:
            LOGGER.error(f"Upscaled path became empty at level {level}. Cannot refine further. Returning last valid path.")
            # current_path holds the last valid path (from level+1)
            break # Exit refinement loop
            
        # 7.2 Define Corridor BBox
        corridor_min_y, corridor_min_x, corridor_max_y, corridor_max_x = get_path_corridor_bbox(
            upscaled_path, pyramid_corridor_width_px, h_curr, w_curr
        )
        LOGGER.debug(f"  Corridor BBox Lvl {level}: Y({corridor_min_y}-{corridor_max_y}), X({corridor_min_x}-{corridor_max_x})")
        
        corridor_edge_map = current_edge_map[corridor_min_y:corridor_max_y, corridor_min_x:corridor_max_x]
        h_corridor, w_corridor = corridor_edge_map.shape
        if h_corridor <= 0 or w_corridor <= 0:
             LOGGER.warning(f"  Corridor resulted in empty sub-image at level {level}. Using upscaled previous path.")
             current_path = upscaled_path # Update path and continue to next level (or finish)
             continue
             
        # 7.3 Get and Snap Control Points for *this* level, adjusted to corridor
        level_scale = pyramid_scales[level]
        # Use the initially snapped points as the base for refinement levels too
        control_points_this_level = scale_point_list(pts_snapped_initial, level_scale)
        control_points_this_level = [(max(0, min(w_curr - 1, p[0])), max(0, min(h_curr - 1, p[1]))) for p in control_points_this_level]
        control_points_this_level = _dedup(control_points_this_level)
        
        control_points_in_corridor = []
        for ptx, pty in control_points_this_level:
            if corridor_min_x <= ptx < corridor_max_x and corridor_min_y <= pty < corridor_max_y:
                 corridor_pt = (ptx - corridor_min_x, pty - corridor_min_y)
                 control_points_in_corridor.append(corridor_pt)
                 
        if len(control_points_in_corridor) < (3 if closed else 2):
            LOGGER.warning(f"  Not enough control points found within corridor at level {level}. Using upscaled previous path.")
            current_path = upscaled_path
            continue

        # Calculate ROI margin for the corridor
        roi_margin_px_corr = max(10, int(0.01 * max(h_corridor, w_corridor)))

        # Snap these corridor-relative points
        snap_px_corr = int(round(min(h_corridor, w_corridor) * (snap_radius_percent / 100)))
        snap_sigma_corr = max(0.1, snap_px_corr * snap_falloff)
        
        inter_pts_corr = control_points_in_corridor
        if snap_px_corr > 0:
            LOGGER.debug(f"  Snapping {len(control_points_in_corridor)} points within corridor Lvl {level} (radius={snap_px_corr}px)")
            inter_pts_corr = _snap_control_points(
                inter_pts_corr, 
                corridor_edge_map,
                snap_px_corr, 
                snap_sigma_corr
            )
            # <<< ADDED: Draw intermediate snap points on debug overlay >>>
            if debug and 'snap_vis' in locals() and snap_vis is not None:
                try:
                    scale_back = 1.0 / level_scale
                    for pre_snap, post_snap in zip(inter_pts_corr, inter_pts_corr):
                        # Convert corridor coords to level coords, then scale to Level 0
                        pre_snap_l0_x = int(round((pre_snap[0] + corridor_min_x) * scale_back))
                        pre_snap_l0_y = int(round((pre_snap[1] + corridor_min_y) * scale_back))
                        post_snap_l0_x = int(round((post_snap[0] + corridor_min_x) * scale_back))
                        post_snap_l0_y = int(round((post_snap[1] + corridor_min_y) * scale_back))
                        pre_snap_l0 = (pre_snap_l0_x, pre_snap_l0_y)
                        post_snap_l0 = (post_snap_l0_x, post_snap_l0_y)
                        cv2.circle(snap_vis, pre_snap_l0, 3, (255, 128, 0), -1) # Blue circle pre-snap
                        if pre_snap_l0 != post_snap_l0:
                            cv2.drawMarker(snap_vis, post_snap_l0, (255, 255, 0), cv2.MARKER_CROSS, 8, 1) # Cyan cross post-snap
                except Exception as e:
                    LOGGER.error(f"Failed to draw intermediate snap debug points (Lvl {level} corridor): {e}")
            # <<< END ADDED >>>
        else:
            # No subdivision occurred for this segment
            # Ensure inter_pts_corr is assigned even if no snap/subdivision
            inter_pts_corr = control_points_in_corridor

        # Prepare for segment optimization within the corridor
        level_refined_path_corridor = [] # Initialize the list to store refined segments for this level
        refine_level_base_image_debug = None
        if debug and level < len(pyramid_images): # Check if debug image is needed and possible
            try:
                level_img_norm = cv2.normalize(pyramid_images[level], None, 0, 255, cv2.NORM_MINMAX, dtype=cv2.CV_8U)
                refine_level_base_image_debug = cv2.cvtColor(level_img_norm, cv2.COLOR_GRAY2BGR)
            except Exception as e:
                LOGGER.warning(f"Could not create base debug image for refinement level {level}: {e}")

        # Use the potentially snapped interpolated points for segment optimization
        for s_corr, e_corr in zip(inter_pts_corr[:-1], inter_pts_corr[1:]):
            seg_corr = _optimise_segment(
                s_corr, e_corr,
                edge_map=corridor_edge_map,
                base_cost=base_cost,
                use_astar=use_astar,
                roi_margin_px=roi_margin_px_corr,
                debug=debug,
                base_debug_image=refine_level_base_image_debug
            )
            seg_level_coords = [(pt_x + corridor_min_x, pt_y + corridor_min_y) for pt_x, pt_y in seg_corr]
            
            if not level_refined_path_corridor:
                level_refined_path_corridor.extend(seg_level_coords)
            else:
                if seg_level_coords and level_refined_path_corridor[-1] == seg_level_coords[0]:
                    level_refined_path_corridor.extend(seg_level_coords[1:])
                elif seg_level_coords:
                    level_refined_path_corridor.extend(seg_level_coords)
                    
        level_refined_path = _dedup(level_refined_path_corridor)
        if closed and level_refined_path and level_refined_path[0] != level_refined_path[-1]:
            level_refined_path.append(level_refined_path[0])
        
        if not level_refined_path:
            LOGGER.warning(f"Path refinement resulted in empty path at level {level}. Using upscaled previous path.")
            current_path = upscaled_path
        else:
             LOGGER.info(f"  Refined path at level {level} has {len(level_refined_path)} points.")
             current_path = level_refined_path
    
    # --- End Refinement Loop ---
    
    # Final result is the path processed down to Level 0 (or the initial path if start_level was 0)
    final_perimeter_points = current_path 
    LOGGER.info(f"Optimization completed. Final path has {len(final_perimeter_points)} points.")

    # --- COMMON FINAL STEPS ---
    if not final_perimeter_points:
        LOGGER.warning("Optimization resulted in an empty path. Returning empty list.")
        return []

    # --- Optional Post-Smoothing ---
    path_to_return = final_perimeter_points
    if post_smoothing_sigma > 0 and len(final_perimeter_points) >= 3:
        LOGGER.info(f"Applying post-smoothing with sigma={post_smoothing_sigma:.2f}")
        path_float = [(float(p[0]), float(p[1])) for p in final_perimeter_points]
        smoothed_float = smooth_path(path_float, post_smoothing_sigma)
        path_to_return = [(int(round(p[0])), int(round(p[1]))) for p in smoothed_float]
        if closed and path_to_return and path_to_return[0] != path_to_return[-1]:
            path_to_return.append(path_to_return[0])
        LOGGER.info(f"Post-smoothing resulted in {len(path_to_return)} points.")
        path_to_return = _dedup(path_to_return) # Dedup after potential endpoint addition
    elif post_smoothing_sigma > 0:
        LOGGER.warning("Post-smoothing requested but path has less than 3 points. Skipping.")

    # Debug: Final path overlay (Commented out)
    # ...

    # <<< ADDED: Save snap overlay image at the end >>>
    if debug and 'snap_vis' in locals() and snap_vis is not None:
         try:
             debug(
                 "snap_overlay",
                 {
                     "image": snap_vis,
                     "filename": f"{image_id}_snap_overlay_combined.png" # Renamed file
                 }
             )
         except Exception as e:
             LOGGER.error(f"Failed to save final snap debug visualization: {e}")
    # <<< END ADDED >>>

    return path_to_return

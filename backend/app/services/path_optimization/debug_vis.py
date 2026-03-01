from __future__ import annotations
"""Centralised OpenCV drawing helpers.

Algorithm code can stay clean by passing *optional* callbacks generated here.
If `enable=False`, `get_debug_drawer()` returns `None`, so call‑sites can keep a
simple `if debug: debug("event", payload)` pattern.
"""
from pathlib import Path
from typing import Callable, Dict
import cv2
import numpy as np
import logging

logger = logging.getLogger(__name__)

def get_debug_drawer(enable: bool, out_dir: Path) -> Callable[[str, Dict], None] | None:
    if not enable:
        return None
    out_dir.mkdir(exist_ok=True, parents=True)

    def _drawer(event: str, payload: Dict):
        if event == "roi":
            # Original ROI handler - might be deprecated if covered by other events
            edge_map = payload["edge"]  # float32 0‑1 ROI
            fn = payload["filename"]
            vis = (edge_map * 255).astype(np.uint8)
            cv2.imwrite(str(out_dir / fn), vis)

        elif event == "preprocess_edge_map":
            # Handles saving the edge map from preprocessing
            image = payload["image"] # Expects uint8 image
            filename = payload["filename"]
            try:
                cv2.imwrite(str(out_dir / filename), image)
            except Exception as e:
                logger.error(f"[DebugVis] Errorsaving {filename}: {e}") # Use print for debug errors

        elif event == "costmap":
            # Handles saving a pre-rendered costmap image
            filename = payload["filename"]
            bgr_image = payload["bgr"] # Expects BGR uint8 image
            try:
                cv2.imwrite(str(out_dir / filename), bgr_image)
            except Exception as e:
                 logger.error(f"[DebugVis] Errorsaving {filename}: {e}")

        elif event == "segment":
            # Handles visualizing a single found segment path on a base image
            points = payload.get("points")
            base_img = payload.get("base_image")
            filename = payload.get("filename") # Filename should be provided by caller
            
            if not points or base_img is None or filename is None:
                logger.warning(f"[DebugVis] 'segment' event skipped: Missing points, base_image, or filename.")
                return

            try:
                vis = base_img.copy()
                if len(points) > 1:
                    pts_cv2 = np.array(points, dtype=np.int32)
                    # Draw segment path in green
                    cv2.polylines(vis, [pts_cv2], isClosed=False, color=(0, 255, 0), thickness=1)
                    # Optional: Draw start/end points of the segment
                    # cv2.circle(vis, points[0], 3, (0, 255, 0), -1)
                    # cv2.circle(vis, points[-1], 3, (0, 0, 255), -1)
                elif len(points) == 1:
                     # Draw single point if segment is just one point
                    cv2.circle(vis, points[0], 3, (0, 255, 0), -1)
                cv2.imwrite(str(out_dir / filename), vis)
            except Exception as e:
                 logger.error(f"[DebugVis] Errordrawing/saving segment {filename}: {e}")

        elif event == "snap_overlay":
            # Handles saving the combined snapping visualization
            image = payload["image"] # Expects BGR uint8 image with drawings
            filename = payload["filename"]
            try:
                cv2.imwrite(str(out_dir / filename), image)
            except Exception as e:
                 logger.error(f"[DebugVis] Errorsaving {filename}: {e}")

        elif event == "final_path_overlay":
             # Handles saving the final path overlay visualization
            image = payload["image"] # Expects BGR uint8 image with drawings
            filename = payload["filename"]
            try:
                cv2.imwrite(str(out_dir / filename), image)
            except Exception as e:
                 logger.error(f"[DebugVis] Errorsaving {filename}: {e}")

        # Extend with more events as needed.
        # Example: elif event == "snap_overlay": ...
        # Example: elif event == "final_path_overlay": ...

    return _drawer

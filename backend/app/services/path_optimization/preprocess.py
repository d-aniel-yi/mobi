from __future__ import annotations
"""Image preprocessing pipeline for edge detection.

This module centralises *all* raw‑pixel manipulation prior to graph search.
It is the **only** place in the package that touches OpenCV directly at the
moment, which keeps algorithm code free from cv2 dependencies.
"""
from pathlib import Path
from typing import Optional, Tuple
import hashlib
import logging

import cv2
import numpy as np

# Import the debug callback factory
from .debug_vis import get_debug_drawer

LOGGER = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Helper: caching edge maps on disk
# ---------------------------------------------------------------------------

CACHE_DIR = Path.home() / ".edge_pathfinder_cache"
CACHE_DIR.mkdir(exist_ok=True)


def _edge_cache_key(image_id: int | str, param_string: str) -> Path:
    hasher = hashlib.sha256()
    hasher.update(f"{image_id}_{param_string}".encode())
    return CACHE_DIR / f"edge_map_{hasher.hexdigest()}.npy"

# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def preprocess_for_edge_finding(
    grayscale: np.ndarray,
    *,
    image_id: int | str,
    gaussian_sigma: float = 1.0,
    enable_adaptive_denoise: bool = True,
    denoise_strength_factor: float = 1.0,
    edge_method: str = "sobel",
    canny_threshold1: int = 50,
    canny_threshold2: int = 150,
    debug_dir: Optional[Path] = None,
) -> Tuple[np.ndarray, Optional[np.ndarray]]:
    """Return *(edge_map_normalised, debug_image)*.

    *edge_map_normalised* is float32 0‑1.  *debug_image* is an 8‑bit BGR preview
    **or None** when `debug_dir` is *None*.
    """
    if grayscale is None or grayscale.ndim != 2:
        raise ValueError("grayscale image must be a 2‑D array")

    # Get the debug callback (will be None if debug_dir is None)
    debug = get_debug_drawer(debug_dir is not None, debug_dir or Path("."))

    param_string = (
        f"sig{gaussian_sigma:.4f}_den{enable_adaptive_denoise}{denoise_strength_factor:.4f}_"
        f"m{edge_method}{canny_threshold1}-{canny_threshold2}"
    )
    cache_path = _edge_cache_key(image_id, param_string)
    if cache_path.exists():
        LOGGER.info("Edge map cache hit: %s", cache_path)
        # Return None for the second value, as debug image is not generated on cache hit
        return np.load(cache_path).astype(np.float32), None
    else:
        LOGGER.info(
            f"Edge map cache miss for image_id: {image_id}, params: {param_string}. Computing..."
        )

    img = grayscale.copy()

    # 1. optional denoising ---------------------------------------------------
    if enable_adaptive_denoise:
        lap_var = cv2.Laplacian(img, cv2.CV_64F).var()
        h = max(1, min(30, (lap_var ** 0.5) * denoise_strength_factor * 0.3))
        if img.dtype != np.uint8:
            img_u8 = cv2.normalize(img, None, 0, 255, cv2.NORM_MINMAX, dtype=cv2.CV_8U)
        else:
            img_u8 = img
        img = cv2.fastNlMeansDenoising(img_u8, h=h, templateWindowSize=7, searchWindowSize=21)

    # 2. Gaussian blur ---------------------------------------------------------
    ksize = int(4 * gaussian_sigma + 0.5) * 2 + 1
    img_blur = cv2.GaussianBlur(img, (ksize, ksize), gaussian_sigma)

    # 3. edge detection --------------------------------------------------------
    if edge_method == "sobel":
        gx = cv2.Sobel(img_blur, cv2.CV_64F, 1, 0, ksize=3)
        gy = cv2.Sobel(img_blur, cv2.CV_64F, 0, 1, ksize=3)
        edge_raw = np.hypot(gx, gy)
        edge_norm = (edge_raw / edge_raw.max()) if edge_raw.max() > 1e-6 else np.zeros_like(edge_raw)
        edge_norm = edge_norm.astype(np.float32)
    elif edge_method == "canny":
        if img_blur.dtype != np.uint8:
            img_blur = cv2.normalize(img_blur, None, 0, 255, cv2.NORM_MINMAX, dtype=cv2.CV_8U)
        edge_norm = cv2.Canny(img_blur, canny_threshold1, canny_threshold2).astype(np.float32) / 255.0
    elif edge_method == "laplacian":
        lap = cv2.Laplacian(img_blur, cv2.CV_64F, ksize=3)
        edge_raw = np.abs(lap)
        edge_norm = (edge_raw / edge_raw.max()) if edge_raw.max() > 1e-6 else np.zeros_like(edge_raw)
        edge_norm = edge_norm.astype(np.float32)
    else:
        raise ValueError(f"unsupported edge_method: {edge_method}")

    # 4. debug output using callback -------------------------------------------
    if debug:
        edge_map_uint8 = (edge_norm * 255).astype(np.uint8)
        debug(
            "preprocess_edge_map",
            {
                "image": edge_map_uint8,
                "filename": f"{image_id}_edge_map_{edge_method}.png",
            },
        )
    np.save(cache_path, edge_norm)
    # Return only the edge map, debug image handled by callback
    return edge_norm.astype(np.float32), None # Return None for the second tuple element

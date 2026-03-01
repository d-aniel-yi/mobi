import numpy as np
from typing import Optional, Tuple
from scipy.ndimage import map_coordinates, gaussian_filter1d
from scipy.signal import find_peaks # Import find_peaks
import logging # Import logging

# Setup logger for this module
logger = logging.getLogger(__name__)

PointInt = Tuple[int, int]

# --- Gradient Edge Finder Class --- START
class GradientEdgeFinder:
    """Finds the steepest gradient orthogonal to a path in a grayscale image, averaging over a small width."""
    def __init__(self, grayscale_image: np.ndarray, search_dist: int = 5, num_samples: int = 21, num_avg_samples: int = 3, smoothing_sigma: float = 1.0, min_gradient_threshold: float = 5.0):
        if grayscale_image is None or grayscale_image.ndim != 2:
            raise ValueError("Grayscale image must be a 2D numpy array.")
        self.image = grayscale_image
        self.search_dist = max(1, search_dist)
        self.num_samples = max(3, num_samples)
        if self.num_samples % 2 == 0:
            self.num_samples += 1 # Ensure odd number for symmetry

        self.num_avg_samples = max(1, num_avg_samples)
        if self.num_avg_samples % 2 == 0:
            self.num_avg_samples += 1 # Ensure odd number for symmetry
        self.avg_width_offset = self.num_avg_samples // 2 # e.g., for 3 samples, offsets are -1, 0, 1

        self.smoothing_sigma = max(0, smoothing_sigma) # Sigma for Gaussian smoothing
        self.min_gradient_threshold = max(0, min_gradient_threshold) # Store the threshold

        self.img_h, self.img_w = self.image.shape
        logger.debug(f"GradientEdgeFinder initialized: search_dist={self.search_dist}, num_samples={self.num_samples}, num_avg={self.num_avg_samples}, sigma={self.smoothing_sigma}, min_grad={self.min_gradient_threshold}")

    def _sample_orthogonal_averaged(self, point: PointInt, norm_x: float, norm_y: float, tan_x: float, tan_y: float) -> Tuple[Optional[np.ndarray], Optional[np.ndarray]]:
        """Samples grayscale values in a grid orthogonal/parallel to the path and averages parallel lines."""
        px, py = point

        # Define sampling steps along normal (t) and tangent (w)
        t_steps = np.linspace(-self.search_dist, self.search_dist, self.num_samples)
        w_steps = np.arange(-self.avg_width_offset, self.avg_width_offset + 1) # e.g., [-1, 0, 1] for num_avg=3

        # Create meshgrid for sampling locations
        tt, ww = np.meshgrid(t_steps, w_steps, indexing='ij') # 'ij' indexing: tt varies along rows, ww along columns

        # Calculate absolute coordinates for each sample point in the grid
        # Grid point = P + t * Normal + w * Tangent
        sample_x = px + tt * norm_x + ww * tan_x
        sample_y = py + tt * norm_y + ww * tan_y

        # Keep only coordinates within image bounds for interpolation
        valid_mask = (sample_x >= 0) & (sample_x < self.img_w - 1) & (sample_y >= 0) & (sample_y < self.img_h - 1)

        # Prepare coordinates for map_coordinates (requires (rows, cols) or (y, x))
        coords = np.vstack((sample_y[valid_mask].ravel(), sample_x[valid_mask].ravel()))

        if coords.shape[1] == 0:
            logger.debug(f"No valid sample grid points within bounds for point {point}")
            return None, None

        try:
            # Sample all valid points at once
            sampled_grid_values_flat = map_coordinates(self.image, coords, order=1, mode='nearest')

            # Create an array to hold the full grid results, filled with NaN initially
            sampled_grid_values = np.full(tt.shape, np.nan, dtype=float)
            # Place the valid sampled values back into the grid structure
            sampled_grid_values[valid_mask] = sampled_grid_values_flat

            # Calculate the mean across the tangent direction (averaging parallel lines)
            # Ignore NaN values in the mean calculation
            averaged_values = np.nanmean(sampled_grid_values, axis=1) # axis=1 corresponds to the w dimension

            # Check if any valid average value was computed
            if np.all(np.isnan(averaged_values)):
                logger.debug(f"All averaged values were NaN for point {point}")
                return None, None

            # Return the averaged 1D profile along the normal and the corresponding t_steps
            return averaged_values, t_steps

        except Exception as e:
            logger.warning(f"map_coordinates (averaged) failed for point {point}: {e}. Skipping refinement.") # Use logger
            return None, None

    def _find_steepest_gradient_t(self, sampled_values: np.ndarray, t_values: np.ndarray) -> Optional[float]:
        """Finds the t-value for the *closest* gradient peak exceeding the threshold."""
        valid_mask = ~np.isnan(sampled_values)
        sampled_values_valid = sampled_values[valid_mask]
        t_values_valid = t_values[valid_mask]

        if len(sampled_values_valid) < 3:
            # logger.debug("Not enough valid samples for gradient calculation.")
            return None

        if self.smoothing_sigma > 0:
            smoothed_values = gaussian_filter1d(sampled_values_valid, sigma=self.smoothing_sigma, mode='nearest')
        else:
            smoothed_values = sampled_values_valid

        # Calculate absolute gradient - use smoothed values
        gradients = np.abs(np.diff(smoothed_values))

        if len(gradients) == 0:
            # logger.debug("No gradients calculated.")
            return None

        # Find peaks in the gradient profile that are above the threshold
        peak_indices, properties = find_peaks(gradients, height=self.min_gradient_threshold)

        if len(peak_indices) == 0:
            logger.debug(f"No gradient peaks found above threshold {self.min_gradient_threshold}")
            return None

        # Calculate the t-value (position) and gradient magnitude for each valid peak
        best_t = None
        min_abs_t = float('inf')
        max_g_at_min_t = -float('inf')

        peak_data = [] # For logging
        for idx in peak_indices:
            # t-value is midpoint between samples that generated the gradient peak
            t_peak = (t_values_valid[idx] + t_values_valid[idx + 1]) / 2.0
            g_peak = gradients[idx]
            abs_t_peak = abs(t_peak)
            peak_data.append(f"(t={t_peak:.2f}, g={g_peak:.2f})")

            # --- Selection Logic: Closest peak, highest gradient as tie-breaker --- 
            if abs_t_peak < min_abs_t:
                min_abs_t = abs_t_peak
                max_g_at_min_t = g_peak
                best_t = t_peak
            elif abs_t_peak == min_abs_t:
                if g_peak > max_g_at_min_t:
                    max_g_at_min_t = g_peak
                    best_t = t_peak # Update best_t only if gradient is higher at same distance
        
        logger.debug(f"Found peaks: [{', '.join(peak_data)}]. Selected t={best_t:.2f} (g={max_g_at_min_t:.2f}) based on closest-highest criteria.")
        return best_t

    def refine_point(self, point: PointInt, prev_point: PointInt, next_point: PointInt) -> PointInt:
        """Refines a point's position based on the max gradient along the normal, averaged over a width."""
        px, py = point
        original_point = point # Keep original for logging

        # Calculate tangent vector
        tan_x = float(next_point[0]) - float(prev_point[0])
        tan_y = float(next_point[1]) - float(prev_point[1])
        mag_sq = tan_x**2 + tan_y**2

        if mag_sq < 1e-6:
            logger.debug(f"Skipping refinement for point {original_point}: Coincident points.")
            return point

        mag = np.sqrt(mag_sq)
        # Normalize tangent
        tan_x /= mag
        tan_y /= mag

        # Calculate normalized normal vector
        norm_x = -tan_y
        norm_y = tan_x

        # Sample along the normal, averaging over width
        averaged_values, t_values = self._sample_orthogonal_averaged(point, norm_x, norm_y, tan_x, tan_y)

        if averaged_values is None or t_values is None:
            logger.debug(f"Skipping refinement for point {original_point}: Sampling failed.")
            return point # Sampling failed

        # Find position of steepest gradient in the averaged profile
        refined_t = self._find_steepest_gradient_t(averaged_values, t_values)

        if refined_t is None:
            logger.debug(f"Skipping refinement for point {original_point}: No suitable gradient peak found.") # Updated log message
            return point

        # Calculate refined coordinates
        refined_x_f = float(px) + refined_t * norm_x
        refined_y_f = float(py) + refined_t * norm_y

        # Clamp to image bounds and convert back to int
        refined_x = int(round(np.clip(refined_x_f, 0, self.img_w - 1)))
        refined_y = int(round(np.clip(refined_y_f, 0, self.img_h - 1)))

        final_point = (refined_x, refined_y)
        logger.debug(f"Refined point {original_point} -> {final_point}")
        return final_point

# --- Gradient Edge Finder Class --- END 
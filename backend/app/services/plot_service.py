from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.db import models
from app.crud import crud_image, crud_measurement
from app.schemas.plot_data import IntensityProfileResponse, IntensityDataPoint, ContourDataPoint, ContourProfileResponse
from app.core.enums import MeasurementTypeEnum
from app.core.config import get_settings
import os
import cv2
import numpy as np
import math
import logging
from scipy.signal import savgol_filter

logger = logging.getLogger(__name__)
settings = get_settings()
OVERSAMPLE_PIXELS = 10  # Define how many pixels to oversample at each end

async def get_intensity_profile(
    db: Session, 
    image_id: str, 
    measurement_id: str, 
    current_user: models.User
) -> IntensityProfileResponse:
    """
    Service function to calculate and return the grayscale intensity profile 
    for a given distance measurement on an image, with oversampling.
    """
    # 1. Validate Image Access and Existence
    db_image = crud_image.get_accessible_image_by_id(db, image_id=image_id, user_id=current_user.id)
    if not db_image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found or user does not have access.")

    image_path = os.path.join(settings.UPLOAD_DIR, db_image.filename)
    if not os.path.exists(image_path):
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Image file not found on server.")

    # Correctly get the measurement and then verify its image_id
    db_measurement = crud_measurement.get_measurement(db, measurement_id=measurement_id, user_id=current_user.id)
    
    if not db_measurement:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or user does not have access.")
    
    if db_measurement.image_id != image_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Measurement does not belong to the specified image.")

    # 3. Check if the measurement is a distance type (or any other 2-point line for now)
    #    The actual measurement type might be stored as 'distance', 'line', etc.
    #    Refer to your MeasurementType definition in app_types/measurement.ts or schemas/measurement.py
    if db_measurement.measurement_type not in ["distance", "line"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Intensity profile is only supported for distance or line measurements. Got type: {db_measurement.measurement_type}")
    
    if not db_measurement.points or len(db_measurement.points) < 2:
         raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Measurement does not have enough points to define a line for an intensity profile.")

    try:
        img = cv2.imread(image_path)
        if img is None:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Could not load image file.")
        
        gray_img = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if len(img.shape) == 3 and img.shape[2] == 3 else img
        if len(gray_img.shape) == 3 and gray_img.shape[2] == 4: # Handle BGRA/RGBA by converting to BGR first
            gray_img = cv2.cvtColor(img, cv2.COLOR_BGRA2GRAY)
        elif len(gray_img.shape) == 3: # Other 3-channel (non-BGR like HSV) or unexpected, attempt direct conversion if possible or error
            # This case should be rare if uploads are typical image formats. For robustness, one might add more specific checks.
            try:
                gray_img = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY) # A common alternative if BGR fails
            except cv2.error:
                 raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Unsupported image format for grayscale conversion.")

        h, w = gray_img.shape

        # Extract points - assuming points are stored as list of dicts [{'x': val, 'y': val}]
        # The schema for Measurement.points should confirm this structure.
        # For robust access, get point data carefully, e.g. db_measurement.points[0]['x'] if points are dicts.
        # Assuming points are dicts like {'x': x_val, 'y': y_val}
        p1_dict = db_measurement.points[0]
        p2_dict = db_measurement.points[1]
        
        p1_orig = (int(round(p1_dict['x'])), int(round(p1_dict['y'])))
        p2_orig = (int(round(p2_dict['x'])), int(round(p2_dict['y'])))

        dx_orig = p2_orig[0] - p1_orig[0]
        dy_orig = p2_orig[1] - p1_orig[1]
        line_length_orig_pixels = math.sqrt(dx_orig**2 + dy_orig**2)

        unit_dx = 0.0
        unit_dy = 0.0
        if line_length_orig_pixels == 0:
            unit_dx = 1.0 # Default to horizontal if points are identical
        else:
            unit_dx = dx_orig / line_length_orig_pixels
            unit_dy = dy_orig / line_length_orig_pixels

        # Define the sampling line: starts OVERSAMPLE_PIXELS before p1_orig and ends OVERSAMPLE_PIXELS after p2_orig
        p_start_sampling = (
            int(round(p1_orig[0] - OVERSAMPLE_PIXELS * unit_dx)),
            int(round(p1_orig[1] - OVERSAMPLE_PIXELS * unit_dy))
        )
        p_end_sampling = (
            int(round(p2_orig[0] + OVERSAMPLE_PIXELS * unit_dx)),
            int(round(p2_orig[1] + OVERSAMPLE_PIXELS * unit_dy))
        )

        raw_profile_data_points: list[IntensityDataPoint] = []
        
        dx_sampling = p_end_sampling[0] - p_start_sampling[0]
        dy_sampling = p_end_sampling[1] - p_start_sampling[1]
        sampling_line_length_pixels = math.sqrt(dx_sampling**2 + dy_sampling**2)

        # Reference x-values for the original start and end points, relative to the start of the *sampling* line
        # These will be used by the frontend if it needs to draw lines relative to the full sampled profile start.
        # However, the frontend will receive distances relative to p1_orig (where p1_orig is at distance 0)

        if sampling_line_length_pixels == 0:
            if 0 <= p_start_sampling[0] < w and 0 <= p_start_sampling[1] < h:
                 intensity = float(gray_img[p_start_sampling[1], p_start_sampling[0]])
                 # Distance is relative to p1_orig; p_start_sampling is -OVERSAMPLE_PIXELS from p1_orig
                 raw_profile_data_points.append(IntensityDataPoint(distance=float(-OVERSAMPLE_PIXELS), intensity=intensity))
        else:
            num_samples = int(round(sampling_line_length_pixels))
            if num_samples == 0: num_samples = 1 

            sampling_dir_x = dx_sampling / sampling_line_length_pixels
            sampling_dir_y = dy_sampling / sampling_line_length_pixels
            ortho_dir_x = -sampling_dir_y
            ortho_dir_y = sampling_dir_x
            
            orthogonal_sample_width = 5 
            half_width = orthogonal_sample_width // 2

            for i in range(num_samples + 1):
                t = i / num_samples if num_samples > 0 else 0.0
                current_x_on_sampling_line = p_start_sampling[0] + t * dx_sampling
                current_y_on_sampling_line = p_start_sampling[1] + t * dy_sampling
                
                # Calculate distance relative to p1_orig (original start point)
                # Distance along sampling line from its start (p_start_sampling) is (t * sampling_line_length_pixels)
                # p1_orig is OVERSAMPLE_PIXELS along this sampling line from p_start_sampling
                distance_from_p1_orig = (t * sampling_line_length_pixels) - OVERSAMPLE_PIXELS

                orthogonal_intensities = []
                for j in range(-half_width, half_width + 1):
                    sample_x = int(round(current_x_on_sampling_line + j * ortho_dir_x))
                    sample_y = int(round(current_y_on_sampling_line + j * ortho_dir_y))

                    if 0 <= sample_x < w and 0 <= sample_y < h:
                        orthogonal_intensities.append(gray_img[sample_y, sample_x])
                
                if orthogonal_intensities:
                    avg_intensity = float(np.mean(orthogonal_intensities))
                    raw_profile_data_points.append(IntensityDataPoint(distance=distance_from_p1_orig, intensity=avg_intensity))

        raw_profile_data_points.sort(key=lambda p: p.distance)

        x_unit = "px"
        y_axis_label = "Grayscale Intensity"
        scale_factor = 1.0
        if db_image.scale_pixels and db_image.scale_real_world_value and db_image.scale_unit:
            if db_image.scale_pixels > 0:
                scale_factor = db_image.scale_real_world_value / db_image.scale_pixels
                x_unit = db_image.scale_unit
            else:
                logger.warning(f"Image {db_image.id} has non-positive scale_pixels ({db_image.scale_pixels}). Using pixel units.")
        
        # The original start point (p1_orig) is now at distance 0 after calibration (if scale_factor != 1)
        # The original end point (p2_orig) is at distance (line_length_orig_pixels * scale_factor)
        final_original_start_x = 0.0 
        final_original_end_x = line_length_orig_pixels * scale_factor
        
        calibrated_intensity_profile: list[IntensityDataPoint] = []
        for pd_point in raw_profile_data_points:
            calibrated_intensity_profile.append(
                IntensityDataPoint(distance=pd_point.distance * scale_factor, intensity=pd_point.intensity)
            )

        # Sort by distance to ensure correct plotting order
        calibrated_intensity_profile.sort(key=lambda p: p.distance)

        final_display_profile: list[IntensityDataPoint] = calibrated_intensity_profile
        gradient_data_points: list[IntensityDataPoint] = []
        
        num_points_for_filter = len(calibrated_intensity_profile)

        # Smooth the calibrated intensity profile for display and for gradient calculation
        if num_points_for_filter > 5: 
            # Adaptive window length for smoothing intensity profile
            # window_length_smooth = int(num_points_for_filter * 0.15) # Example: 15% for display smoothing
            # if window_length_smooth % 2 == 0: window_length_smooth += 1
            # if window_length_smooth > num_points_for_filter: window_length_smooth = num_points_for_filter if num_points_for_filter % 2 != 0 else num_points_for_filter -1
            # polyorder_smooth = 2
            # if window_length_smooth <= polyorder_smooth: polyorder_smooth = window_length_smooth -1
            
            # Using fixed moderate smoothing for the display profile for now, adjust as needed
            window_length_smooth = 5 
            polyorder_smooth = 2
            if window_length_smooth > num_points_for_filter : window_length_smooth = num_points_for_filter if num_points_for_filter % 2 != 0 else num_points_for_filter -1
            if window_length_smooth <= polyorder_smooth: polyorder_smooth = window_length_smooth -1
            
            if window_length_smooth > 0 and polyorder_smooth >=0 and window_length_smooth % 2 != 0: 
                try:
                    intensity_values_np = np.array([p.intensity for p in calibrated_intensity_profile])
                    smoothed_intensity_values_np = savgol_filter(intensity_values_np, window_length_smooth, polyorder_smooth, deriv=0)
                    temp_smoothed_list: list[IntensityDataPoint] = []
                    for i, p_orig in enumerate(calibrated_intensity_profile):
                        temp_smoothed_list.append(IntensityDataPoint(distance=p_orig.distance, intensity=smoothed_intensity_values_np[i]))
                    final_display_profile = temp_smoothed_list
                except Exception as sg_err:
                    logger.warning(f"Errorapplying Savitzky-Golay for smoothing: {sg_err}. Using original profile for display.")       
            else:
                logger.debug(f"Skipping display profile smoothing due to invalid parameters (window: {window_length_smooth}, poly: {polyorder_smooth}).")
        else:
            logger.debug(f"Skipping display profile smoothing due to insufficient points: {num_points_for_filter}")

        # Calculate Gradient using Savitzky-Golay derivative on the *original calibrated* (but not additionally display-smoothed) intensity data for more responsiveness
        # Or, use `final_display_profile` if you prefer gradient from the exact displayed (smoothed) curve.
        # For this iteration, let's calculate gradient from the `final_display_profile` for consistency with displayed curve.
        if num_points_for_filter > 5: 
            # Adaptive window length for gradient calculation (can be different from display smoothing)
            # window_length_grad = int(num_points_for_filter * 0.05) # Example: 5% for gradient, often smaller for derivative
            # if window_length_grad < 3 : window_length_grad = 3 # Minimum practical window
            # if window_length_grad % 2 == 0: window_length_grad +=1
            # if window_length_grad > num_points_for_filter: window_length_grad = num_points_for_filter if num_points_for_filter % 2 != 0 else num_points_for_filter -1
            # polyorder_grad = 2
            # if window_length_grad <= polyorder_grad: polyorder_grad = window_length_grad -1
            
            # Using fixed, potentially smaller window for derivative calculation for responsiveness
            window_length_grad = 5
            polyorder_grad = 2
            if window_length_grad > num_points_for_filter : window_length_grad = num_points_for_filter if num_points_for_filter % 2 != 0 else num_points_for_filter -1
            if window_length_grad <= polyorder_grad: polyorder_grad = window_length_grad -1

            if window_length_grad > 0 and polyorder_grad >=0 and window_length_grad % 2 != 0: 
                try:
                    source_intensity_for_grad = np.array([p.intensity for p in final_display_profile]) # Use final_display_profile intensities
                    source_distance_for_grad = np.array([p.distance for p in final_display_profile])
                    
                    # Calculate average spacing for delta, crucial if distances are not perfectly uniform
                    avg_delta_x = np.mean(np.diff(source_distance_for_grad)) if len(source_distance_for_grad) > 1 else 1.0
                    if avg_delta_x == 0 : avg_delta_x = 1.0 # Avoid division by zero if all distances are same (should not happen)

                    gradient_values_np = savgol_filter(source_intensity_for_grad, window_length_grad, polyorder_grad, deriv=1, delta=avg_delta_x)
                    
                    for i in range(len(gradient_values_np)):
                        # Assign gradient to the original distance points (or midpoints if preferred, but SG gives value at point)
                        gradient_data_points.append(IntensityDataPoint(distance=source_distance_for_grad[i], intensity=gradient_values_np[i]))
                except Exception as sg_err_grad:
                    logger.warning(f"Errorapplying Savitzky-Golay for gradient: {sg_err_grad}. Gradient will be empty.")
            else:
                logger.debug(f"Skipping gradient calculation due to invalid SG parameters (window: {window_length_grad}, poly: {polyorder_grad}).")
        else:
            logger.debug(f"Skipping gradient calculation due to insufficient points: {num_points_for_filter}")
            
        # Fallback to simple diff if SG gradient failed or was skipped and we still want a gradient
        if not gradient_data_points and len(final_display_profile) >=2:
            logger.debug("Falling back to simple difference for gradient calculation.")
            for i in range(len(final_display_profile) - 1):
                p1 = final_display_profile[i]
                p2 = final_display_profile[i+1]
                delta_intensity = p2.intensity - p1.intensity
                delta_distance = p2.distance - p1.distance
                if delta_distance != 0:
                    gradient_data_points.append(IntensityDataPoint(distance=(p1.distance + p2.distance) / 2.0, intensity=delta_intensity / delta_distance))

        return IntensityProfileResponse(
            profile=final_display_profile, 
            gradient_profile=gradient_data_points,
            x_axis_unit=x_unit,
            y_axis_label=y_axis_label, 
            original_start_x=final_original_start_x,
            original_end_x=final_original_end_x
        )

    except HTTPException as http_exc: # Re-raise known HTTP exceptions
        raise http_exc
    except Exception as e:
        logger.error(f"Errorcalculating intensity profile for image {image_id}, measurement {measurement_id}: {e}")
        import traceback
        traceback.print_exc() # For detailed server-side debugging
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error calculating intensity profile: {str(e)}")


async def get_contour_profile(
    db: Session,
    image_id: str,
    measurement_id: str,
    current_user: models.User
) -> ContourProfileResponse:
    """
    Service function to return the contour points for a given PATH or POLYGON measurement.
    The points are returned in their original pixel coordinates, but axis units are provided.
    """
    try:
        # 1. Validate Image Access and Existence
        db_image = crud_image.get_accessible_image_by_id(db, image_id=image_id, user_id=current_user.id)
        if not db_image:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found or user does not have access.")

        image_path = os.path.join(settings.UPLOAD_DIR, db_image.filename)
        if not os.path.exists(image_path):
            # This check might be less critical if we only use measurement.points,
            # but good for consistency and if image metadata (like scale) is vital.
            # If image file is strictly not needed, this could be removed or made a warning.
            logger.warning(f"Image file {image_path} not found on server, but proceeding as only measurement data might be needed.")
            # Depending on strictness, could raise:
            # raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Image file not found on server.")

        # 2. Get Measurement and Validate
        db_measurement = crud_measurement.get_measurement(db, measurement_id=measurement_id, user_id=current_user.id)
        if not db_measurement:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or user does not have access.")
        
        if db_measurement.image_id != image_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Measurement does not belong to the specified image.")

        # 3. Check Measurement Type
        if db_measurement.measurement_type not in [MeasurementTypeEnum.PATH.value, MeasurementTypeEnum.POLYGON.value, MeasurementTypeEnum.EDGE_PATH.value]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Contour profile is only supported for PATH, POLYGON, or EDGE_PATH measurements. Got type: {db_measurement.measurement_type}"
            )

        # 4. Check Points
        if not db_measurement.points or len(db_measurement.points) == 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Measurement does not have points to plot.")

        # 5. Extract and Transform Points
        contour_data_points: list[ContourDataPoint] = []
        for point_data in db_measurement.points:
            # Assuming point_data is a dict-like structure or an object SQLAlchemy converts to dict
            # Accessing 'x' and 'y' which should be present based on Point schema in measurement.py
            try:
                x = point_data['x']
                y = point_data['y']
                contour_data_points.append(ContourDataPoint(x=float(x), y=float(y)))
            except (KeyError, TypeError, ValueError) as e:
                logger.error(f"Errorprocessing point data {point_data}: {e}")
                raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Invalid point data format in measurement.")


        # 6. Determine Axis Units
        x_unit = "px"
        y_unit = "px"
        if db_image.scale_pixels and db_image.scale_real_world_value and db_image.scale_unit:
            if db_image.scale_pixels > 0:
                # We are only providing the unit, not scaling the actual coordinate values for the contour plot
                x_unit = db_image.scale_unit
                y_unit = db_image.scale_unit
            else:
                logger.warning(f"Image {db_image.id} has non-positive scale_pixels ({db_image.scale_pixels}). Using pixel units for contour.")
        
        # 7. Return Response
        return ContourProfileResponse(
            profile=contour_data_points,
            x_axis_unit=x_unit,
            y_axis_unit=y_unit
        )

    except HTTPException as http_exc: # Re-raise known HTTP exceptions
        raise http_exc
    except Exception as e:
        logger.error(f"Errorgenerating contour profile for image {image_id}, measurement {measurement_id}: {e}")
        import traceback
        traceback.print_exc() # For detailed server-side debugging
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error generating contour profile: {str(e)}")
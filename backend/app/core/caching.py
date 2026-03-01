import hashlib
from typing import Optional


ALGORITHM_VERSION_INTENSITY = "v1"
ALGORITHM_VERSION_CONTOUR = "v1"


def _safe_str(value: Optional[object]) -> str:
    if value is None:
        return ""
    return str(value)


def build_measurement_profile_etag(
    profile_type: str,
    image_id: str,
    measurement_id: str,
    image_updated_at: Optional[object],
    measurement_updated_at: Optional[object],
    image_scale_pixels: Optional[float],
    image_scale_real_world_value: Optional[float],
    image_scale_unit: Optional[str],
    image_rotation_angle: Optional[float],
) -> str:
    """
    Build a deterministic ETag for measurement-derived profile endpoints.

    The ETag considers:
    - profile_type: e.g., "intensity" | "contour"
    - ids: image_id, measurement_id
    - update timestamps: image.updated_at, measurement.updated_at
    - image scale fields and rotation angle (affect units/orientation)
    - an algorithm version to allow cache busting when logic changes
    """

    algo_version = (
        ALGORITHM_VERSION_INTENSITY if profile_type == "intensity" else ALGORITHM_VERSION_CONTOUR
    )

    etag_basis = "|".join(
        [
            "profile",
            profile_type,
            algo_version,
            _safe_str(image_id),
            _safe_str(measurement_id),
            _safe_str(image_updated_at),
            _safe_str(measurement_updated_at),
            _safe_str(image_scale_pixels),
            _safe_str(image_scale_real_world_value),
            _safe_str(image_scale_unit),
            _safe_str(image_rotation_angle),
        ]
    )

    # Return a weak ETag to signal it's derived from multiple fields, not the exact bytes of the response
    digest = hashlib.sha1(etag_basis.encode("utf-8")).hexdigest()
    return f'W/"{digest}"'



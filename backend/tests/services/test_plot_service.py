import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import HTTPException

from app.services.plot_service import get_contour_profile
from app.schemas.plot_data import ContourProfileResponse, ContourDataPoint
from app.core.enums import MeasurementTypeEnum
from app.db import models

# Mark all tests in this module as asyncio
pytestmark = pytest.mark.asyncio

@pytest.fixture
def mock_db_session():
    return MagicMock()

@pytest.fixture
def mock_current_user():
    user = models.User(id="test_user_id", username="testuser")
    return user

@pytest.fixture
def mock_image_no_scale():
    image = models.Image(
        id="test_image_id_no_scale",
        filename="test_image.png",
        # No scale info
        scale_pixels=None,
        scale_real_world_value=None,
        scale_unit=None
    )
    return image

@pytest.fixture
def mock_image_with_scale():
    image = models.Image(
        id="test_image_id_with_scale",
        filename="test_image_scaled.png",
        scale_pixels=10,
        scale_real_world_value=1,
        scale_unit="mm"
    )
    return image

@pytest.fixture
def mock_measurement_path(mock_image_no_scale):
    measurement = models.Measurement(
        id="path_measurement_id",
        image_id=mock_image_no_scale.id,
        measurement_type=MeasurementTypeEnum.PATH,
        points=[{'x': 10, 'y': 20}, {'x': 30, 'y': 40}, {'x': 50, 'y': 50}],
        user_id="test_user_id"
    )
    return measurement

@pytest.fixture
def mock_measurement_polygon(mock_image_with_scale):
    measurement = models.Measurement(
        id="polygon_measurement_id",
        image_id=mock_image_with_scale.id,
        measurement_type=MeasurementTypeEnum.POLYGON,
        points=[{'x': 1, 'y': 2}, {'x': 3, 'y': 4}, {'x': 5, 'y': 6}, {'x': 1, 'y': 2}],
        user_id="test_user_id"
    )
    return measurement

@pytest.fixture
def mock_measurement_no_points(mock_image_no_scale):
    measurement = models.Measurement(
        id="no_points_measurement_id",
        image_id=mock_image_no_scale.id,
        measurement_type=MeasurementTypeEnum.PATH,
        points=[],
        user_id="test_user_id"
    )
    return measurement

@pytest.fixture
def mock_measurement_wrong_type(mock_image_no_scale):
    measurement = models.Measurement(
        id="wrong_type_measurement_id",
        image_id=mock_image_no_scale.id,
        measurement_type=MeasurementTypeEnum.DISTANCE, # Not PATH or POLYGON
        points=[{'x': 10, 'y': 20}, {'x': 30, 'y': 40}],
        user_id="test_user_id"
    )
    return measurement

# --- Test Cases ---

@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_path_no_scale(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_image_no_scale,
    mock_measurement_path
):
    mock_get_image.return_value = mock_image_no_scale
    # Ensure the measurement uses the same image_id as the mock_image_no_scale
    mock_measurement_path.image_id = mock_image_no_scale.id
    mock_get_measurement.return_value = mock_measurement_path

    result = await get_contour_profile(
        db=mock_db_session,
        image_id=mock_image_no_scale.id,
        measurement_id=mock_measurement_path.id,
        current_user=mock_current_user
    )

    assert isinstance(result, ContourProfileResponse)
    assert len(result.profile) == len(mock_measurement_path.points)
    for i, p_data in enumerate(mock_measurement_path.points):
        assert result.profile[i].x == float(p_data['x'])
        assert result.profile[i].y == float(p_data['y'])
    assert result.x_axis_unit == "px"
    assert result.y_axis_unit == "px"
    mock_get_image.assert_called_once_with(db=mock_db_session, image_id=mock_image_no_scale.id, user_id=mock_current_user.id)
    mock_get_measurement.assert_called_once_with(db=mock_db_session, measurement_id=mock_measurement_path.id, user_id=mock_current_user.id)


@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_polygon_with_scale(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_image_with_scale,
    mock_measurement_polygon
):
    mock_get_image.return_value = mock_image_with_scale
    # Ensure the measurement uses the same image_id
    mock_measurement_polygon.image_id = mock_image_with_scale.id
    mock_get_measurement.return_value = mock_measurement_polygon

    result = await get_contour_profile(
        db=mock_db_session,
        image_id=mock_image_with_scale.id,
        measurement_id=mock_measurement_polygon.id,
        current_user=mock_current_user
    )

    assert isinstance(result, ContourProfileResponse)
    assert len(result.profile) == len(mock_measurement_polygon.points)
    for i, p_data in enumerate(mock_measurement_polygon.points):
        assert result.profile[i].x == float(p_data['x'])
        assert result.profile[i].y == float(p_data['y'])
    assert result.x_axis_unit == mock_image_with_scale.scale_unit
    assert result.y_axis_unit == mock_image_with_scale.scale_unit


@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_wrong_measurement_type(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_image_no_scale,
    mock_measurement_wrong_type
):
    mock_get_image.return_value = mock_image_no_scale
    mock_measurement_wrong_type.image_id = mock_image_no_scale.id
    mock_get_measurement.return_value = mock_measurement_wrong_type

    with pytest.raises(HTTPException) as exc_info:
        await get_contour_profile(
            db=mock_db_session,
            image_id=mock_image_no_scale.id,
            measurement_id=mock_measurement_wrong_type.id,
            current_user=mock_current_user
        )
    assert exc_info.value.status_code == 400
    assert "only supported for PATH or POLYGON" in exc_info.value.detail


@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_no_points(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_image_no_scale,
    mock_measurement_no_points
):
    mock_get_image.return_value = mock_image_no_scale
    mock_measurement_no_points.image_id = mock_image_no_scale.id
    mock_get_measurement.return_value = mock_measurement_no_points

    with pytest.raises(HTTPException) as exc_info:
        await get_contour_profile(
            db=mock_db_session,
            image_id=mock_image_no_scale.id,
            measurement_id=mock_measurement_no_points.id,
            current_user=mock_current_user
        )
    assert exc_info.value.status_code == 400
    assert "does not have points to plot" in exc_info.value.detail

@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_image_not_found(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_measurement_path # Use any valid measurement fixture
):
    mock_get_image.return_value = None # Simulate image not found
    # The measurement's image_id doesn't strictly matter here as get_image is mocked first
    mock_get_measurement.return_value = mock_measurement_path 

    with pytest.raises(HTTPException) as exc_info:
        await get_contour_profile(
            db=mock_db_session,
            image_id="non_existent_image_id",
            measurement_id=mock_measurement_path.id,
            current_user=mock_current_user
        )
    assert exc_info.value.status_code == 404
    assert "Image not found" in exc_info.value.detail

@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_measurement_not_found(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_image_no_scale # Use any valid image fixture
):
    mock_get_image.return_value = mock_image_no_scale
    mock_get_measurement.return_value = None # Simulate measurement not found

    with pytest.raises(HTTPException) as exc_info:
        await get_contour_profile(
            db=mock_db_session,
            image_id=mock_image_no_scale.id,
            measurement_id="non_existent_measurement_id",
            current_user=mock_current_user
        )
    assert exc_info.value.status_code == 404
    assert "Measurement not found" in exc_info.value.detail

@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_measurement_does_not_belong_to_image(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_image_no_scale,
    mock_measurement_path
):
    mock_get_image.return_value = mock_image_no_scale
    # Modify the measurement's image_id to be different from the one being requested
    mock_measurement_path.image_id = "another_image_id" 
    mock_get_measurement.return_value = mock_measurement_path

    with pytest.raises(HTTPException) as exc_info:
        await get_contour_profile(
            db=mock_db_session,
            image_id=mock_image_no_scale.id, # Requesting for mock_image_no_scale
            measurement_id=mock_measurement_path.id,
            current_user=mock_current_user
        )
    assert exc_info.value.status_code == 400
    assert "Measurement does not belong to the specified image" in exc_info.value.detail

# Test for point data format error (simpler to mock the points directly with bad data)
@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_invalid_point_data(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_image_no_scale
):
    mock_get_image.return_value = mock_image_no_scale
    
    bad_points_measurement = models.Measurement(
        id="bad_points_measurement_id",
        image_id=mock_image_no_scale.id,
        measurement_type=MeasurementTypeEnum.PATH,
        points=[{'x': 10, 'y': 20}, {'bad_key': 30, 'y': 40}], # One point is missing 'x'
        user_id="test_user_id"
    )
    mock_get_measurement.return_value = bad_points_measurement

    with pytest.raises(HTTPException) as exc_info:
        await get_contour_profile(
            db=mock_db_session,
            image_id=mock_image_no_scale.id,
            measurement_id=bad_points_measurement.id,
            current_user=mock_current_user
        )
    assert exc_info.value.status_code == 500 # Or 400 depending on how you want to classify this
    assert "Invalid point data format" in exc_info.value.detail

# Test case for image with non-positive scale_pixels (should default to 'px')
@patch('app.services.plot_service.crud_image.get_accessible_image_by_id', new_callable=AsyncMock)
@patch('app.services.plot_service.crud_measurement.get_measurement', new_callable=AsyncMock)
async def test_get_contour_profile_non_positive_scale_pixels(
    mock_get_measurement,
    mock_get_image,
    mock_db_session,
    mock_current_user,
    mock_measurement_path # Use a path measurement
):
    # Create a mock image with non-positive scale_pixels
    image_non_positive_scale = models.Image(
        id="test_image_non_positive_scale",
        filename="test_image_non_positive_scale.png",
        scale_pixels=0, # Non-positive
        scale_real_world_value=1,
        scale_unit="mm"
    )
    mock_get_image.return_value = image_non_positive_scale
    
    # Ensure the measurement uses this image's ID
    mock_measurement_path.image_id = image_non_positive_scale.id
    mock_get_measurement.return_value = mock_measurement_path

    result = await get_contour_profile(
        db=mock_db_session,
        image_id=image_non_positive_scale.id,
        measurement_id=mock_measurement_path.id,
        current_user=mock_current_user
    )

    assert isinstance(result, ContourProfileResponse)
    assert result.x_axis_unit == "px" # Should default to px
    assert result.y_axis_unit == "px" # Should default to px
    # Add other assertions as needed (e.g., profile points)
    assert len(result.profile) == len(mock_measurement_path.points)

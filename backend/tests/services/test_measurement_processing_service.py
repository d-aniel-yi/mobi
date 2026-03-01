import pytest
from unittest.mock import MagicMock, AsyncMock, patch, call
from fastapi import HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional, Dict

# Import the function to test and related schemas/models
from app.services.measurement_processing_service import calculate_interval_distances, find_segment_intersection
from app.schemas.processing import IntervalCalculationRequest
from app.schemas.measurement import MeasurementCreate, Point
from app.db.models import Image as DBImage, Measurement as DBMeasurement, User as DBUser
from app.core.enums import MeasurementTypeEnum

# Mark all tests in this module as asyncio
# pytestmark = pytest.mark.asyncio

# --- Test Data Fixtures ---

@pytest.fixture
def mock_db_session() -> MagicMock:
    """Provides a mock SQLAlchemy Session."""
    session = MagicMock(spec=Session)
    # Mock commit/rollback/refresh if needed, though individual CRUD mocks might handle this
    session.commit = MagicMock()
    session.rollback = MagicMock()
    session.refresh = MagicMock()
    return session

@pytest.fixture
def sample_owner_id() -> int:
    return 1

@pytest.fixture
def sample_image_id() -> int:
    return 101

@pytest.fixture
def mock_image_with_scale(sample_image_id: int, sample_owner_id: int) -> DBImage:
    """Provides a mock Image object with scale (10 px/mm)."""
    # Ensure ONLY valid DBImage fields are passed
    return DBImage(
        id=sample_image_id,
        user_id=sample_owner_id,
        filename="test_image.png",
        original_filename="test_image.png",
        path=f"/uploads/{sample_image_id}.png",
        width=800,
        height=600,
        file_size=12345,
        mime_type="image/png",
        scale_pixels=100.0,            # Correct field
        scale_real_world_value=10.0, # Correct field
        scale_unit="mm"                # Correct field
        # NO scale_pixels_per_unit HERE
    )

@pytest.fixture
def mock_image_no_scale(sample_image_id: int, sample_owner_id: int) -> DBImage:
    """Provides a mock Image object without scale."""
    # Ensure ONLY valid DBImage fields are passed
    return DBImage(
        id=sample_image_id,
        user_id=sample_owner_id,
        filename="test_image_no_scale.png",
        original_filename="test_image_no_scale.png",
        path=f"/uploads/{sample_image_id}_no_scale.png",
        width=640,
        height=480,
        file_size=54321,
        mime_type="image/png",
        scale_pixels=None,             # Correct field (None)
        scale_real_world_value=None, # Correct field (None)
        scale_unit=None                # Correct field (None)
        # NO scale_pixels_per_unit HERE
    )

@pytest.fixture
def mock_measurement1(sample_image_id: int, sample_owner_id: int) -> DBMeasurement:
    """Provides a mock Measurement object (e.g., a vertical line)."""
    return DBMeasurement(
        id=1,
        image_id=sample_image_id,
        user_id=sample_owner_id,
        type="path",
        points=[[50, 10], [50, 110]],
        value=100,
        unit='px',
        measurement_type='path'
    )

@pytest.fixture
def mock_measurement2(sample_image_id: int, sample_owner_id: int) -> DBMeasurement:
    """Provides another mock Measurement object (e.g., another vertical line)."""
    return DBMeasurement(
        id=2,
        image_id=sample_image_id,
        user_id=sample_owner_id,
        type="path",
        points=[[150, 10], [150, 110]],
        value=100,
        unit='px',
        measurement_type='path'
    )

@pytest.fixture
def mock_measurement3_h(sample_image_id: int, sample_owner_id: int) -> DBMeasurement:
    """Provides a mock Measurement object (e.g., a horizontal line)."""
    return DBMeasurement(
        id=3,
        image_id=sample_image_id,
        user_id=sample_owner_id,
        type="path",
        points=[[10, 50], [110, 50]],
        value=100,
        unit='px',
        measurement_type='path'
    )

@pytest.fixture
def mock_measurement4_h(sample_image_id: int, sample_owner_id: int) -> DBMeasurement:
    """Provides another mock Measurement object (e.g., another horizontal line)."""
    return DBMeasurement(
        id=4,
        image_id=sample_image_id,
        user_id=sample_owner_id,
        type="path",
        points=[[10, 150], [110, 150]],
        value=100,
        unit='px',
        measurement_type='path'
    )

@pytest.fixture
def mock_measurement_distance_type(sample_image_id: int, sample_owner_id: int) -> DBMeasurement:
    """Provides a mock Measurement object with type 'distance' (like a simple path)."""
    return DBMeasurement(
        id=6,
        image_id=sample_image_id,
        user_id=sample_owner_id,
        type="distance", # Set type to distance
        points=[[50, 10], [50, 110]], # Same geometry as mock_measurement1
        value=100, unit='px', measurement_type='distance' # Match type
    )

@pytest.fixture
def mock_measurement_edge_path_type(sample_image_id: int, sample_owner_id: int) -> DBMeasurement:
    """Provides a mock Measurement object with type 'edge_path' (like a simple path)."""
    return DBMeasurement(
        id=7,
        image_id=sample_image_id,
        user_id=sample_owner_id,
        type="edge_path", # Set type to edge_path
        points=[[150, 10], [150, 110]], # Same geometry as mock_measurement2
        value=100, unit='px', measurement_type='edge_path' # Match type
    )

# --- Test Cases ---

@pytest.mark.asyncio
async def test_calculate_interval_distances_horizontal_happy_path(
    mock_db_session: MagicMock,
    mocker: MagicMock, # pytest-mock fixture
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement,
    mock_measurement2: DBMeasurement
):
    """Test successful horizontal interval calculation with image scale."""
    # Arrange
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1.id, mock_measurement2.id],
        direction='horizontal',
        interval_value=5.0, # 5 mm interval
        label_prefix="Test H"
    )
    
    # Mock CRUD functions
    mock_crud_image_get = mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mock_crud_measurement_get_multi = mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement2]
    )
    
    # Mock the create function
    created_items = []
    def mock_create(*, db, measurement_data, user_id):
        mock_result = MagicMock(spec=DBMeasurement)
        mock_result.id = hash(measurement_data['label']) 
        mock_result.image_id = measurement_data['image_id']
        mock_result.user_id = user_id
        mock_result.type = measurement_data['type']
        mock_result.label = measurement_data['label']
        mock_result.value = measurement_data['value']
        mock_result.unit = measurement_data['unit']
        mock_result.points = measurement_data['points']
        mock_result.measurement_type = measurement_data['measurement_type']
        created_items.append(mock_result)
        return mock_result
        
    mock_crud_measurement_create = mocker.patch(
        'app.crud.crud_measurement.create_measurement', 
        side_effect=mock_create
    )

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session,
        image_id=sample_image_id,
        owner_id=sample_owner_id,
        calc_input=calc_input
    )

    # Assert
    mock_crud_image_get.assert_called_once_with(db=mock_db_session, image_id=sample_image_id, user_id=sample_owner_id)
    mock_crud_measurement_get_multi.assert_called_once_with(
        db=mock_db_session, owner_id=sample_owner_id, ids=calc_input.measurement_ids
    )
    
    # Expected calculations:
    # Image scale: 10 px/mm
    # Interval: 5 mm -> 50 pixels
    # Measurement points: [[50, 10], [50, 110]], [[150, 10], [150, 110]]
    # Y range (perpendicular): min=10, max=110
    # Sampling points (y): 10, 60, 110
    # At y=10: Intersects at (50, 10) and (150, 10). Distance = 150-50 = 100 px = 10 mm. Points=[(50, 10), (150, 10)]
    # At y=60: Intersects at (50, 60) and (150, 60). Distance = 100 px = 10 mm. Points=[(50, 60), (150, 60)]
    # At y=110: Intersects at (50, 110) and (150, 110). Distance = 100 px = 10 mm. Points=[(50, 110), (150, 110)]
    
    assert len(results) == 3
    
    # Check calls to create_measurement (with points as dicts)
    expected_calls = [
        call(db=mock_db_session, measurement_data={'image_id': '101', 'type': 'distance', 'measurement_type': 'distance', 'label': 'Test H H 1', 'value': 10.0, 'unit': 'mm', 'points': [{'x': 50.0, 'y': 10.0}, {'x': 150.0, 'y': 10.0}]}, user_id=1),
        call(db=mock_db_session, measurement_data={'image_id': '101', 'type': 'distance', 'measurement_type': 'distance', 'label': 'Test H H 2', 'value': 10.0, 'unit': 'mm', 'points': [{'x': 50.0, 'y': 60.0}, {'x': 150.0, 'y': 60.0}]}, user_id=1),
        call(db=mock_db_session, measurement_data={'image_id': '101', 'type': 'distance', 'measurement_type': 'distance', 'label': 'Test H H 3', 'value': 10.0, 'unit': 'mm', 'points': [{'x': 50.0, 'y': 110.0}, {'x': 150.0, 'y': 110.0}]}, user_id=1)
    ]
    mock_crud_measurement_create.assert_has_calls(expected_calls, any_order=False)
    assert mock_crud_measurement_create.call_count == 3

    # Check returned results (expecting points as dicts)
    assert results[0].label == "Test H H 1"
    assert results[0].value == 10.0
    assert results[0].unit == "mm"
    assert results[0].points == [{'x': 50.0, 'y': 10.0}, {'x': 150.0, 'y': 10.0}]
    
    assert results[1].label == "Test H H 2"
    assert results[1].value == 10.0
    assert results[1].unit == "mm"
    assert results[1].points == [{'x': 50.0, 'y': 60.0}, {'x': 150.0, 'y': 60.0}]

    assert results[2].label == "Test H H 3"
    assert results[2].value == 10.0
    assert results[2].unit == "mm"
    assert results[2].points == [{'x': 50.0, 'y': 110.0}, {'x': 150.0, 'y': 110.0}]

@pytest.mark.asyncio
async def test_calculate_interval_distances_vertical_happy_path(
    mock_db_session: MagicMock,
    mocker: MagicMock, 
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage, 
    mock_measurement3_h: DBMeasurement, # Horizontal line at y=50
    mock_measurement4_h: DBMeasurement  # Horizontal line at y=150
):
    """Test successful vertical interval calculation with image scale."""
    # Arrange
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement3_h.id, mock_measurement4_h.id],
        direction='vertical',
        interval_value=10.0, # 10 mm interval
        label_prefix="Test V"
    )
    
    mock_crud_image_get = mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mock_crud_measurement_get_multi = mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement3_h, mock_measurement4_h]
    )
    
    # Mock the create function
    created_items = []
    def mock_create(*, db, measurement_data, user_id):
        mock_result = MagicMock(spec=DBMeasurement)
        mock_result.id = hash(measurement_data['label']) 
        mock_result.image_id = measurement_data['image_id']
        mock_result.user_id = user_id
        mock_result.type = measurement_data['type']
        mock_result.label = measurement_data['label']
        mock_result.value = measurement_data['value']
        mock_result.unit = measurement_data['unit']
        mock_result.points = measurement_data['points']
        mock_result.measurement_type = measurement_data['measurement_type']
        created_items.append(mock_result)
        return mock_result
        
    mock_crud_measurement_create = mocker.patch(
        'app.crud.crud_measurement.create_measurement', 
        side_effect=mock_create
    )

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session,
        image_id=sample_image_id,
        owner_id=sample_owner_id,
        calc_input=calc_input
    )

    # Assert
    # Expected calculations:
    # Image scale: 10 px/mm
    # Interval: 10 mm -> 100 pixels
    # Measurement points: [[10, 50], [110, 50]], [[10, 150], [110, 150]]
    # X range (perpendicular): min=10, max=110
    # Sampling points (x): 10, 110 
    # At x=10: Intersects at (10, 50) and (10, 150). Distance = 150-50 = 100 px = 10 mm. Points=[(10, 50), (10, 150)]
    # At x=110: Intersects at (110, 50) and (110, 150). Distance = 100 px = 10 mm. Points=[(110, 50), (110, 150)]
    
    assert len(results) == 2
    assert mock_crud_measurement_create.call_count == 2
    
    # Check calls (with points as dicts and exclude_unset=True)
    expected_calls = [
        call(db=mock_db_session, measurement_data={
            'image_id': '101', 
            'measurement_type': MeasurementTypeEnum.DISTANCE, # Pydantic v2 might keep enum here
            'label': 'Test V V 1', 
            'points': [{'x': 10.0, 'y': 50.0}, {'x': 10.0, 'y': 150.0}], 
            'value': 10.0, 
            'unit': 'mm',
            'type': 'distance'
            # Removed default fields like color, refine_*
            }, user_id=1),
        call(db=mock_db_session, measurement_data={
            'image_id': '101', 
            'measurement_type': MeasurementTypeEnum.DISTANCE, 
            'label': 'Test V V 2', 
            'points': [{'x': 110.0, 'y': 50.0}, {'x': 110.0, 'y': 150.0}], 
            'value': 10.0, 
            'unit': 'mm',
            'type': 'distance'
            }, user_id=1)
    ]
    # Use mocker.ANY for measurement_type if enum comparison is tricky
    # expected_calls = [... measurement_data={..., 'measurement_type': mocker.ANY, ...} ...]
    mock_crud_measurement_create.assert_has_calls(expected_calls, any_order=False)

    # Check results (expecting points as dicts)
    assert results[0].label == "Test V V 1"
    assert results[0].value == 10.0
    assert results[0].points == [{'x': 10.0, 'y': 50.0}, {'x': 10.0, 'y': 150.0}]
    assert results[1].label == "Test V V 2"
    assert results[1].value == 10.0
    assert results[1].points == [{'x': 110.0, 'y': 50.0}, {'x': 110.0, 'y': 150.0}]

@pytest.mark.asyncio
async def test_calculate_interval_distances_no_scale(
    mock_db_session: MagicMock,
    mocker: MagicMock, 
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_no_scale: DBImage, # Use image without scale
    mock_measurement1: DBMeasurement,
    mock_measurement2: DBMeasurement
):
    """Test horizontal calculation when image has no scale (uses pixels)."""
    # Arrange
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1.id, mock_measurement2.id],
        direction='horizontal',
        interval_value=25.0, # 25 pixels interval
        label_prefix="Test Px"
    )
    
    mock_crud_image_get = mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_no_scale)
    mock_crud_measurement_get_multi = mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement2]
    )
    mock_crud_measurement_create = mocker.patch('app.crud.crud_measurement.create_measurement', return_value=MagicMock(spec=DBMeasurement))

    # Act
    await calculate_interval_distances(
        db=mock_db_session,
        image_id=sample_image_id,
        owner_id=sample_owner_id,
        calc_input=calc_input
    )

    # Assert
    # Expected calculations:
    # Image scale: None -> use px
    # Interval: 25 px
    # Y range: [10, 110]
    # Sampling points (y): 10, 35, 60, 85, 110
    # Distance at each point: 150-50 = 100 px
    
    assert mock_crud_measurement_create.call_count == 5
    
    # Check the first and last calls for correctness (points as dicts)
    first_call_args_data = mock_crud_measurement_create.call_args_list[0].kwargs['measurement_data']
    last_call_args_data = mock_crud_measurement_create.call_args_list[4].kwargs['measurement_data']
    
    assert first_call_args_data['label'] == "Test Px H 1"
    assert first_call_args_data['value'] == 100.0
    assert first_call_args_data['unit'] == 'px'
    assert first_call_args_data['points'] == [{'x': 50.0, 'y': 10.0}, {'x': 150.0, 'y': 10.0}]

    assert last_call_args_data['label'] == "Test Px H 5"
    assert last_call_args_data['value'] == 100.0
    assert last_call_args_data['unit'] == 'px'
    assert last_call_args_data['points'] == [{'x': 50.0, 'y': 110.0}, {'x': 150.0, 'y': 110.0}]

@pytest.mark.asyncio
async def test_calculate_interval_distances_image_not_found(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int
):
    """Test error handling when image is not found."""
    # Arrange
    calc_input = IntervalCalculationRequest(measurement_ids=[1, 2], direction='horizontal', interval_value=10)
    mock_crud_image_get = mocker.patch('app.crud.crud_image.get_image_by_id', return_value=None) # Image not found
    
    # Act & Assert
    with pytest.raises(HTTPException) as exc_info:
        await calculate_interval_distances(
            db=mock_db_session, image_id=sample_image_id, owner_id=sample_owner_id, calc_input=calc_input
        )
    assert exc_info.value.status_code == 404
    assert f"Image with id {sample_image_id} not found" in exc_info.value.detail
    mock_crud_image_get.assert_called_once_with(db=mock_db_session, image_id=sample_image_id, user_id=sample_owner_id)

@pytest.mark.asyncio
async def test_calculate_interval_distances_measurement_not_found(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement # Only provide one measurement back
):
    """Test error handling when one measurement is not found or owned."""
    # Arrange
    requested_ids = [mock_measurement1.id, 999] # Request ID 999 which won't be found
    calc_input = IntervalCalculationRequest(measurement_ids=requested_ids, direction='horizontal', interval_value=10)
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mock_crud_measurement_get_multi = mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1] # Only return the first measurement
    )
    
    # Act & Assert
    with pytest.raises(HTTPException) as exc_info:
        await calculate_interval_distances(
            db=mock_db_session, image_id=sample_image_id, owner_id=sample_owner_id, calc_input=calc_input
        )
    assert exc_info.value.status_code == 404
    assert "Measurements not found or not owned: {999}" in exc_info.value.detail
    mock_crud_measurement_get_multi.assert_called_once_with(db=mock_db_session, owner_id=sample_owner_id, ids=requested_ids)

@pytest.mark.asyncio
async def test_calculate_interval_distances_incompatible_type(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement, 
    mock_measurement2: DBMeasurement
):
    """Test error handling when a measurement has an incompatible type."""
    # Arrange
    mock_measurement2.type = "annotation" # Incompatible type
    calc_input = IntervalCalculationRequest(measurement_ids=[mock_measurement1.id, mock_measurement2.id], direction='horizontal', interval_value=10)
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement2]
    )
    
    # Act & Assert
    with pytest.raises(HTTPException) as exc_info:
        await calculate_interval_distances(
            db=mock_db_session, image_id=sample_image_id, owner_id=sample_owner_id, calc_input=calc_input
        )
    assert exc_info.value.status_code == 400
    assert f"Measurement ID {mock_measurement2.id} has incompatible type 'annotation'" in exc_info.value.detail

@pytest.mark.asyncio
async def test_calculate_interval_distances_interval_too_small(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage, # Scale = 10px/mm
    mock_measurement1: DBMeasurement,
    mock_measurement2: DBMeasurement
):
    """Test error handling when the calculated pixel interval is less than 1."""
    # Arrange
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1.id, mock_measurement2.id],
        direction='horizontal',
        interval_value=0.05 # 0.05 mm -> 0.5 pixels with scale 10px/mm
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement2]
    )
    
    # Act & Assert
    with pytest.raises(HTTPException) as exc_info:
        await calculate_interval_distances(
            db=mock_db_session, image_id=sample_image_id, owner_id=sample_owner_id, calc_input=calc_input
        )
    assert exc_info.value.status_code == 400
    assert "Calculated pixel interval (0.50px) is too small" in exc_info.value.detail

@pytest.mark.asyncio
async def test_calculate_interval_distances_no_overlap(
    mock_db_session: MagicMock,
    mocker: MagicMock, 
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement, # Vertical line y=[10, 110]
    mock_measurement2: DBMeasurement  # Shift this one down so they don't overlap vertically
):
    """Test scenario where measurements do not overlap in the perpendicular range."""
    # Arrange
    # Modify measurement2 points to be below measurement1 vertically
    mock_measurement2.points = [[150, 120], [150, 220]] # y=[120, 220]
    
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1.id, mock_measurement2.id],
        direction='horizontal',
        interval_value=5.0, 
        label_prefix="Test NoOverlap"
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement2]
    )
    mock_crud_measurement_create = mocker.patch('app.crud.crud_measurement.create_measurement')

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session,
        image_id=sample_image_id,
        owner_id=sample_owner_id,
        calc_input=calc_input
    )

    # Assert
    # Expected calculations:
    # Y range: min=10, max=220
    # Loop runs from 10 to 220 with step 50 (10, 60, 110, 160, 210)
    # At y=10, 60, 110: Intersects only measurement1. min_x=50, max_x=50. Skip.
    # At y=160, 210: Intersects only measurement2. min_x=150, max_x=150. Skip.
    # No valid span found in any interval.
    
    assert len(results) == 0 # Expect no measurements to be created
    mock_crud_measurement_create.assert_not_called() # Verify create was never called

@pytest.mark.asyncio
async def test_calculate_interval_distances_tangent_or_single_intersection(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement, # Vertical line x=50, y=[10, 110]
    mock_measurement2: DBMeasurement  # Vertical line x=150, y=[10, 110]
):
    """Test skipping intervals where only one shape is intersected or it's tangent."""
    # Arrange
    # Modify measurement1 to be shorter, so some sampling lines only hit measurement2
    mock_measurement1.points = [[50, 60], [50, 110]] # y=[60, 110]
    
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1.id, mock_measurement2.id],
        direction='horizontal',
        interval_value=5.0, # 5mm -> 50px interval
        label_prefix="Test Tangent"
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement2]
    )
    
    # Use the same mock_create setup as happy path tests
    created_items = []
    def mock_create(*, db, measurement_data, user_id):
        mock_result = MagicMock(spec=DBMeasurement)
        mock_result.id = hash(measurement_data['label']) 
        mock_result.image_id = measurement_data['image_id']
        mock_result.user_id = user_id
        mock_result.type = measurement_data['type']
        mock_result.label = measurement_data['label']
        mock_result.value = measurement_data['value']
        mock_result.unit = measurement_data['unit']
        mock_result.points = measurement_data['points']
        mock_result.measurement_type = measurement_data['measurement_type']
        created_items.append(mock_result)
        return mock_result
    mock_crud_measurement_create = mocker.patch(
        'app.crud.crud_measurement.create_measurement', 
        side_effect=mock_create
    )

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session,
        image_id=sample_image_id,
        owner_id=sample_owner_id,
        calc_input=calc_input
    )

    # Assert
    # Expected calculations:
    # Y range: min=10 (from m2), max=110. Sampling points (y): 10, 60, 110
    # At y=10: Intersects only m2 at (150, 10). min_x=150, max_x=150. Skip.
    # At y=60: Intersects m1 at (50, 60) and m2 at (150, 60). Distance = 100px = 10mm. Create.
    # At y=110: Intersects m1 at (50, 110) and m2 at (150, 110). Distance = 100px = 10mm. Create.
    
    assert len(results) == 2 # Only 2 measurements should be created
    assert mock_crud_measurement_create.call_count == 2
    
    # Check the created measurements (labels should be Test Tangent H 1 and H 2)
    assert results[0].label == "Test Tangent H 1"
    assert results[0].points == [{'x': 50.0, 'y': 60.0}, {'x': 150.0, 'y': 60.0}]
    assert results[1].label == "Test Tangent H 2"
    assert results[1].points == [{'x': 50.0, 'y': 110.0}, {'x': 150.0, 'y': 110.0}]

@pytest.mark.asyncio
async def test_calculate_interval_distances_zero_distance(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement # Vertical line x=50, y=[10, 110]
):
    """Test skipping intervals where calculated distance is zero (overlapping shapes)."""
    # Arrange
    # Create a second measurement that is identical to the first
    mock_measurement_overlap = DBMeasurement(
        id=5, image_id=sample_image_id, user_id=sample_owner_id,
        type="path", points=[[50, 10], [50, 110]], value=100, unit='px', measurement_type='path'
    )
    
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1.id, mock_measurement_overlap.id],
        direction='horizontal',
        interval_value=5.0, # 5mm -> 50px interval
        label_prefix="Test Zero"
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement_overlap]
    )
    mock_crud_measurement_create = mocker.patch('app.crud.crud_measurement.create_measurement')

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session,
        image_id=sample_image_id,
        owner_id=sample_owner_id,
        calc_input=calc_input
    )

    # Assert
    # Expected calculations:
    # Y range: [10, 110]. Sampling points (y): 10, 60, 110
    # At each y: Intersects both shapes at x=50. min_x=50, max_x=50. Skip.
    
    assert len(results) == 0 # Expect no measurements created
    mock_crud_measurement_create.assert_not_called()

@pytest.mark.asyncio
async def test_calculate_interval_distances_crud_failure(
    mock_db_session: MagicMock,
    mocker: MagicMock, 
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement,
    mock_measurement2: DBMeasurement
):
    """Test error propagation if crud_measurement.create_measurement fails."""
    # Arrange
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1.id, mock_measurement2.id],
        direction='horizontal',
        interval_value=5.0, 
        label_prefix="Test Fail"
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1, mock_measurement2]
    )
    
    # Mock create_measurement to raise an exception on the second call
    call_count = 0
    def mock_create_with_failure(*, db, measurement_data, user_id):
        nonlocal call_count
        call_count += 1
        if call_count == 2:
            raise HTTPException(status_code=500, detail="Simulated DB error on create")
        # Otherwise, return a dummy successful result for the first call
        mock_result = MagicMock(spec=DBMeasurement)
        mock_result.id = hash(measurement_data['label'])
        # ... (set other attributes as needed) ... 
        return mock_result

    mock_crud_measurement_create = mocker.patch(
        'app.crud.crud_measurement.create_measurement', 
        side_effect=mock_create_with_failure
    )

    # Act & Assert
    with pytest.raises(HTTPException) as exc_info:
        await calculate_interval_distances(
            db=mock_db_session,
            image_id=sample_image_id,
            owner_id=sample_owner_id,
            calc_input=calc_input
        )
        
    # Check that the exception from the CRUD layer was propagated
    assert exc_info.value.status_code == 500
    assert "Simulated DB error on create" in exc_info.value.detail
    
    # Verify that create_measurement was called twice (first succeeded, second failed)
    assert mock_crud_measurement_create.call_count == 2

@pytest.mark.asyncio
async def test_calculate_interval_distances_with_distance_types(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement_distance_type: DBMeasurement, # Use distance type
    mock_measurement2: DBMeasurement # Use path type (as stand-in with same geo)
):
    """Test calculation works with 'distance' type inputs."""
    # Arrange
    # Rename mock_measurement2 to have same geometry but distance type for this test
    mock_measurement2_dist = DBMeasurement(
        id=mock_measurement2.id, image_id=sample_image_id, user_id=sample_owner_id,
        type="distance", points=mock_measurement2.points, value=100, unit='px', measurement_type='distance'
    )
    
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement_distance_type.id, mock_measurement2_dist.id],
        direction='horizontal',
        interval_value=5.0, 
        label_prefix="Test DistType"
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement_distance_type, mock_measurement2_dist]
    )
    mock_create = mocker.patch('app.crud.crud_measurement.create_measurement', return_value=MagicMock(spec=DBMeasurement))

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session, image_id=sample_image_id, owner_id=sample_owner_id, calc_input=calc_input
    )

    # Assert
    # Expect same results as horizontal happy path because geometry is the same
    assert mock_create.call_count == 3 
    # Check first call args data for basic correctness
    first_call_data = mock_create.call_args_list[0].kwargs['measurement_data']
    assert first_call_data['label'] == "Test DistType H 1"
    assert first_call_data['value'] == 10.0
    assert first_call_data['unit'] == 'mm'
    assert first_call_data['points'] == [{'x': 50.0, 'y': 10.0}, {'x': 150.0, 'y': 10.0}]

@pytest.mark.asyncio
async def test_calculate_interval_distances_with_edge_path_types(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement1: DBMeasurement, # Use path type (as stand-in with same geo)
    mock_measurement_edge_path_type: DBMeasurement # Use edge_path type
):
    """Test calculation works with 'edge_path' type inputs."""
    # Arrange
    # Rename mock_measurement1 to have same geometry but edge_path type for this test
    mock_measurement1_edge = DBMeasurement(
        id=mock_measurement1.id, image_id=sample_image_id, user_id=sample_owner_id,
        type="edge_path", points=mock_measurement1.points, value=100, unit='px', measurement_type='edge_path'
    )
    
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement1_edge.id, mock_measurement_edge_path_type.id],
        direction='horizontal',
        interval_value=5.0, 
        label_prefix="Test EdgeType"
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement1_edge, mock_measurement_edge_path_type]
    )
    mock_create = mocker.patch('app.crud.crud_measurement.create_measurement', return_value=MagicMock(spec=DBMeasurement))

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session, image_id=sample_image_id, owner_id=sample_owner_id, calc_input=calc_input
    )

    # Assert
    # Expect same results as horizontal happy path because geometry is the same
    assert mock_create.call_count == 3
    first_call_data = mock_create.call_args_list[0].kwargs['measurement_data']
    assert first_call_data['label'] == "Test EdgeType H 1"
    assert first_call_data['value'] == 10.0

@pytest.mark.asyncio
async def test_calculate_interval_distances_with_mixed_types(
    mock_db_session: MagicMock,
    mocker: MagicMock,
    sample_owner_id: int,
    sample_image_id: int,
    mock_image_with_scale: DBImage,
    mock_measurement_distance_type: DBMeasurement, # Use distance type
    mock_measurement_edge_path_type: DBMeasurement  # Use edge_path type
):
    """Test calculation works with mixed compatible types (distance, edge_path)."""
    # Arrange
    calc_input = IntervalCalculationRequest(
        measurement_ids=[mock_measurement_distance_type.id, mock_measurement_edge_path_type.id],
        direction='horizontal',
        interval_value=5.0, 
        label_prefix="Test MixedType"
    )
    
    mocker.patch('app.crud.crud_image.get_image_by_id', return_value=mock_image_with_scale)
    mocker.patch(
        'app.crud.crud_measurement.get_multi_by_ids_and_owner', 
        return_value=[mock_measurement_distance_type, mock_measurement_edge_path_type]
    )
    mock_create = mocker.patch('app.crud.crud_measurement.create_measurement', return_value=MagicMock(spec=DBMeasurement))

    # Act
    results = await calculate_interval_distances(
        db=mock_db_session, image_id=sample_image_id, owner_id=sample_owner_id, calc_input=calc_input
    )

    # Assert
    # Expect same results as horizontal happy path because geometry is the same
    assert mock_create.call_count == 3
    first_call_data = mock_create.call_args_list[0].kwargs['measurement_data']
    assert first_call_data['label'] == "Test MixedType H 1"
    assert first_call_data['value'] == 10.0

# --- Tests for helper function (optional but good practice) ---

def test_find_segment_intersection_horizontal_hit():
    segment = ((10, 10), (10, 110)) # Vertical segment
    intersection = find_segment_intersection(segment, sampling_value=50, direction='horizontal')
    assert intersection == (10, 50)

def test_find_segment_intersection_horizontal_miss():
    segment = ((10, 10), (10, 110)) # Vertical segment
    intersection = find_segment_intersection(segment, sampling_value=150, direction='horizontal')
    assert intersection is None

def test_find_segment_intersection_vertical_hit():
    segment = ((10, 50), (110, 50)) # Horizontal segment
    intersection = find_segment_intersection(segment, sampling_value=60, direction='vertical')
    assert intersection == (60, 50)

def test_find_segment_intersection_vertical_miss():
    segment = ((10, 50), (110, 50)) # Horizontal segment
    intersection = find_segment_intersection(segment, sampling_value=150, direction='vertical')
    assert intersection is None

def test_find_segment_intersection_sloped_horizontal_hit():
    segment = ((10, 10), (110, 110)) # Sloped segment y=x
    intersection = find_segment_intersection(segment, sampling_value=60, direction='horizontal')
    assert intersection == (60, 60) # Expect x = y = 60

def test_find_segment_intersection_sloped_vertical_hit():
    segment = ((10, 10), (110, 110)) # Sloped segment y=x
    intersection = find_segment_intersection(segment, sampling_value=70, direction='vertical')
    assert intersection == (70, 70) # Expect y = x = 70

def test_find_segment_intersection_sloped_horizontal_miss_range():
    segment = ((10, 10), (110, 110)) # Sloped segment y=x
    # Sampling line y = 120 is outside segment's y-range [10, 110]
    intersection = find_segment_intersection(segment, sampling_value=120, direction='horizontal')
    assert intersection is None

def test_find_segment_intersection_horizontal_segment_on_line():
    segment = ((10, 50), (110, 50)) # Horizontal segment
    # Sampling line y=50 is *on* the segment
    intersection = find_segment_intersection(segment, sampling_value=50, direction='horizontal')
    # Based on current implementation, this returns None
    assert intersection is None

def test_find_segment_intersection_vertical_segment_on_line():
    segment = ((50, 10), (50, 110)) # Vertical segment
    # Sampling line x=50 is *on* the segment
    intersection = find_segment_intersection(segment, sampling_value=50, direction='vertical')
    # Based on current implementation, this returns None
    assert intersection is None 
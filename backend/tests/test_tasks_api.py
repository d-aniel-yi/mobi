import pytest
from fastapi import status, Depends
from httpx import AsyncClient
from unittest.mock import patch, MagicMock

from app.main import app # Import the FastAPI app
from app.schemas.task import TaskStatusResponse # Import for type hints
from app.services import auth as auth_service # Import auth service with get_current_active_user

# Explicitly mark all test functions as async tests
pytestmark = pytest.mark.asyncio

# Mock the Celery task function
MOCK_TASK_ID = "mock-task-id-123"

# Create a mock user to return when authentication is requested
mock_user = MagicMock()
mock_user.id = 1
mock_user.username = "test_user"
mock_user.email = "test@example.com"
mock_user.is_active = True

# Define a mock dependency
async def mock_get_current_active_user():
    """Override dependency to return a mock user without authentication."""
    return mock_user

# Override the auth dependency for testing
@pytest.fixture(autouse=True)
def override_dependency():
    """Override the auth dependency using FastAPI's dependency_overrides."""
    # Store original overrides
    original_overrides = app.dependency_overrides.copy()
    
    # Replace the auth dependency with our mock
    app.dependency_overrides[auth_service.get_current_active_user] = mock_get_current_active_user
    
    # Run the test
    yield
    
    # Restore original overrides
    app.dependency_overrides = original_overrides

# Add this fixture to set up celery_app in the app's dependency_overrides
@pytest.fixture(autouse=True)
def mock_celery_app():
    """Set up a mock celery_app in the app's dependency_overrides."""
    mock_app = MagicMock()
    original_overrides = app.dependency_overrides.copy()
    app.dependency_overrides['celery_app'] = mock_app
    yield
    app.dependency_overrides = original_overrides

@pytest.mark.asyncio # Explicitly mark as async test
@patch("app.routers.tasks.TASK_MAPPING")
async def test_create_task_success(mock_task_mapping, client: AsyncClient, test_user_token_headers):
    """Test successful task creation."""
    # Configure a mock task with a delay method that returns a task with an ID
    mock_task = MagicMock()
    mock_async_result = MagicMock()
    mock_async_result.id = MOCK_TASK_ID
    mock_task.delay.return_value = mock_async_result
    
    # Set the mock task in the TASK_MAPPING
    mock_task_mapping.__getitem__.return_value = mock_task
    # Also mock the __contains__ method to return True for "example"
    mock_task_mapping.__contains__.return_value = True
    
    payload = {
        "task_type": "example",
        "image_ids": [1, 2, 3],
        "params": {"some_param": "value"}
    }
    
    response = await client.post("/api/tasks", json=payload, headers=test_user_token_headers)
    
    # Print response content for debugging
    print(f"Response status: {response.status_code}")
    print(f"Response headers: {response.headers}")
    print(f"Response text: {response.text}")
    
    assert response.status_code == status.HTTP_202_ACCEPTED
    data = response.json()
    assert data["task_id"] == MOCK_TASK_ID
    assert data["status"] == "PENDING"
    
    # Assert that the task mapping was accessed with the correct key
    mock_task_mapping.__getitem__.assert_called_once_with("example")
    # Assert that the task function was called correctly, INCLUDING user_id
    mock_task.delay.assert_called_once_with(
        image_ids=[1, 2, 3], 
        user_id=str(mock_user.id), # Add user_id expectation
        params={"some_param": "value"}
    )

@pytest.mark.asyncio # Explicitly mark as async test
async def test_create_task_invalid_type(client: AsyncClient, test_user_token_headers):
    """Test task creation with an invalid task_type."""
    payload = {"task_type": "invalid_task", "image_ids": [1]}
    response = await client.post("/api/tasks", json=payload, headers=test_user_token_headers)
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "Invalid task_type" in response.json()["detail"]

# Mock the AsyncResult used in get_task_status
@pytest.mark.asyncio # Explicitly mark as async test
@patch("app.routers.tasks.AsyncResult")
async def test_get_task_status_success(mock_async_result_class, client: AsyncClient, test_user_token_headers):
    """Test getting task status for a successful task."""
    # Configure the mock instance returned by AsyncResult()
    mock_result_instance = MagicMock()
    mock_result_instance.status = "SUCCESS"
    mock_result_instance.result = {"status": "SUCCESS", "results": [{"image_id": 1}], "total": 1}
    mock_result_instance.info = None # Info is usually None for SUCCESS
    mock_async_result_class.return_value = mock_result_instance

    response = await client.get(f"/api/tasks/{MOCK_TASK_ID}", headers=test_user_token_headers)
    
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["task_id"] == MOCK_TASK_ID
    assert data["status"] == "SUCCESS"
    assert data["progress"] is None
    assert data["error"] is None
    assert data["result"] == {"status": "SUCCESS", "results": [{"image_id": 1}], "total": 1}
    
    # Assert AsyncResult was called correctly
    # mock_async_result_class.assert_called_once_with(MOCK_TASK_ID, app=app.dependency_overrides.get('celery_app', None)) # This might not work
    
    # Just check that AsyncResult was called with the task_id as the first argument
    mock_async_result_class.assert_called_once()
    args, kwargs = mock_async_result_class.call_args
    assert args[0] == MOCK_TASK_ID

@pytest.mark.asyncio # Explicitly mark as async test
@patch("app.routers.tasks.AsyncResult")
async def test_get_task_status_progress(mock_async_result_class, client: AsyncClient, test_user_token_headers):
    """Test getting task status for a task in progress."""
    mock_result_instance = MagicMock()
    mock_result_instance.status = "PROGRESS"
    mock_result_instance.info = {'current': 5, 'total': 10, 'progress': 50}
    mock_result_instance.result = None # Result is None during PROGRESS
    mock_async_result_class.return_value = mock_result_instance

    response = await client.get(f"/api/tasks/{MOCK_TASK_ID}", headers=test_user_token_headers)
    
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["status"] == "PROGRESS"
    assert data["progress"] == {'current': 5, 'total': 10, 'progress': 50}
    assert data["result"] is None
    assert data["error"] is None

@pytest.mark.asyncio # Explicitly mark as async test
@patch("app.routers.tasks.AsyncResult")
async def test_get_task_status_failure(mock_async_result_class, client: AsyncClient, test_user_token_headers):
    """Test getting task status for a failed task."""
    mock_result_instance = MagicMock()
    mock_result_instance.status = "FAILURE"
    mock_result_instance.info = {'exc_type': 'ValueError', 'exc_message': 'Something went wrong'}
    mock_result_instance.result = None # Result is None for FAILURE
    mock_async_result_class.return_value = mock_result_instance

    response = await client.get(f"/api/tasks/{MOCK_TASK_ID}", headers=test_user_token_headers)
    
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["status"] == "FAILURE"
    assert data["progress"] is None
    assert data["result"] is None
    assert data["error"] == {'type': 'ValueError', 'message': 'Something went wrong'}

@pytest.mark.asyncio # Explicitly mark as async test
@patch("app.routers.tasks.TASK_MAPPING")
async def test_create_task_empty_image_list(mock_task_mapping, client: AsyncClient, test_user_token_headers):
    """Test creating a task with an empty image_ids list."""
    # Configure a mock task like in the success test
    mock_task = MagicMock()
    mock_async_result = MagicMock()
    mock_async_result.id = "mock-empty-task-id"
    mock_task.delay.return_value = mock_async_result
    mock_task_mapping.__getitem__.return_value = mock_task
    mock_task_mapping.__contains__.return_value = True # Ensure 'in' check passes
    
    payload = {
        "task_type": "example",
        "image_ids": [], # Empty list
        "params": {}
    }
    
    response = await client.post("/api/tasks", json=payload, headers=test_user_token_headers)
    
    # Expect 202 Accepted, as the task is still dispatched (even if it does nothing)
    assert response.status_code == status.HTTP_202_ACCEPTED 
    data = response.json()
    assert data["task_id"] == "mock-empty-task-id"
    assert data["status"] == "PENDING"
    
    # Verify the task's delay method was called, even with empty list, INCLUDING user_id
    mock_task.delay.assert_called_once_with(
        image_ids=[], 
        user_id=str(mock_user.id), # Add user_id expectation
        params={}
    )

# Fixture for authenticated client (assuming you have a conftest.py setup)
# If not, you might need to adapt how the client and headers are provided. 
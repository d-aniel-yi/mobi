import pytest
from unittest.mock import MagicMock, patch
import time

# Import the helper functions directly
from backend.app.services.task_queue.tasks import _execute_batch_processing, _process_single_image_with_db
from celery.exceptions import Ignore

# Test the undecorated helper function directly
def test_execute_batch_processing_success():
    """Test the core batch processing logic for successful completion."""
    # Mock the task context object that the helper expects
    mock_task_instance = MagicMock()
    mock_task_instance.request = MagicMock()
    mock_task_instance.request.id = "test-task-success-id"
    mock_task_instance.update_state = MagicMock() # Mock the update_state method
    
    image_ids = [10, 20, 30]
    params = {"test_param": 123}
    
    # Call the helper function directly, passing the mock instance
    result = _execute_batch_processing(mock_task_instance, image_ids, params)
    
    # Assertions on the result (remain the same)
    assert result["status"] == "SUCCESS"
    assert result["total"] == 3
    assert len(result["results"]) == 3
    assert result["results"][0]["image_id"] == 10
    assert result["results"][1]["image_id"] == 20
    assert result["results"][2]["image_id"] == 30
    assert all(r["status"] == "success" for r in result["results"])
    
    # Assertions on progress updates (remain the same, using mock_task_instance)
    assert mock_task_instance.update_state.call_count == 3
    mock_task_instance.update_state.assert_any_call(
        state='PROGRESS', 
        meta={'current': 1, 'total': 3, 'progress': 33}
    )
    mock_task_instance.update_state.assert_called_with(
        state='PROGRESS', 
        meta={'current': 3, 'total': 3, 'progress': 100}
    )

# Patch time.sleep inside the tasks module where the helper function lives
@patch("app.tasks.time.sleep", return_value=None) 
def test_execute_batch_processing_failure(mock_sleep):
    """Test the core batch processing logic when an exception occurs."""
    # Mock the task context object
    mock_task_instance = MagicMock()
    mock_task_instance.request = MagicMock()
    mock_task_instance.request.id = "test-task-failure-id"
    mock_task_instance.update_state = MagicMock()
    
    image_ids = [1, 2] 
    params = {}
    
    # Mock the part inside the helper that might fail (simulated by sleep)
    original_sleep = time.sleep 
    call_count = 0
    def side_effect_sleep(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        if call_count > 1:
            raise ValueError("Simulated processing error")
        return None

    mock_sleep.side_effect = side_effect_sleep
    
    # Expect the helper function to raise the exception
    with pytest.raises(ValueError, match="Simulated processing error"):
        # Call the helper function directly
        _execute_batch_processing(mock_task_instance, image_ids, params)
        
    # Assertions on state updates (remain the same, using mock_task_instance)
    mock_task_instance.update_state.assert_any_call(
        state='PROGRESS', 
        meta={'current': 1, 'total': 2, 'progress': 50}
    )
    mock_task_instance.update_state.assert_called_with(
        state='FAILURE', 
        meta={
            'exc_type': 'ValueError', 
            'exc_message': 'Simulated processing error',
            'current': 1, 
            'total': 2,
            'progress': 50
        }
    ) 

# --- Tests for _process_single_image_with_db (Core Logic Helper) --- 

def test_process_single_image_with_db_success():
    """Test the helper for processing a single image successfully."""
    mock_task_instance = MagicMock()
    mock_task_instance.request.id = "test-task-1"
    mock_processing_func = MagicMock(return_value={"new_path": "/processed/img_1.png"})
    mock_processing_func.__name__ = "mock_success_processing"
    mock_db = MagicMock()
    image_id = 1
    user_id = "user-abc"
    params = {"threshold": 128}
    
    result = _process_single_image_with_db(
        task_instance=mock_task_instance,
        image_id=image_id,
        processing_func=mock_processing_func,
        db=mock_db,
        user_id=user_id,
        params=params
    )
    
    assert result == {
        "image_id": 1,
        "status": "success",
        "result": {"new_path": "/processed/img_1.png"}
    }
    # Verify the processing function was called correctly
    mock_processing_func.assert_called_once_with(
        db=mock_db, 
        image_id=str(image_id), # Ensure ID is passed as string
        user_id=user_id, 
        threshold=128 # Check params were unpacked
    )

def test_process_single_image_with_db_failure():
    """Test the helper for processing a single image when the function fails."""
    mock_task_instance = MagicMock()
    mock_task_instance.request.id = "test-task-2"
    error_message = "Processing failed due to reasons"
    mock_processing_func = MagicMock(side_effect=ValueError(error_message))
    mock_processing_func.__name__ = "mock_failure_processing"
    mock_db = MagicMock()
    image_id = 2
    user_id = "user-xyz"
    params = {"contrast": 1.5}
    
    result = _process_single_image_with_db(
        task_instance=mock_task_instance,
        image_id=image_id,
        processing_func=mock_processing_func,
        db=mock_db,
        user_id=user_id,
        params=params
    )
    
    assert result == {
        "image_id": 2,
        "status": "failure",
        "error": error_message
    }
    # Verify the processing function was called correctly
    mock_processing_func.assert_called_once_with(
        db=mock_db, 
        image_id=str(image_id), # Ensure ID is passed as string
        user_id=user_id, 
        contrast=1.5 # Check params were unpacked
    ) 

    # --- Test Scenario 1: Processing function raises specific error (e.g., file not found) ---
    mock_task_instance_1 = MagicMock()
    mock_task_instance_1.request.id = "test-task-filenotfound"
    file_not_found_error = FileNotFoundError("Image file /path/to/img.png not found")
    mock_processing_func_1 = MagicMock(side_effect=file_not_found_error)
    mock_processing_func_1.__name__ = "mock_filenotfound_processing"
    mock_db_1 = MagicMock()
    image_id_1 = 3
    user_id_1 = "user-abc"
    params_1 = {"threshold": 128} 
    
    result_1 = _process_single_image_with_db(
        task_instance=mock_task_instance_1,
        image_id=image_id_1,
        processing_func=mock_processing_func_1,
        db=mock_db_1,
        user_id=user_id_1,
        params=params_1
    )
    
    assert result_1 == {
        "image_id": 3,
        "status": "failure",
        "error": str(file_not_found_error) # Check error message propagates
    }
    mock_processing_func_1.assert_called_once_with(
        db=mock_db_1, image_id=str(image_id_1), user_id=user_id_1, **params_1
    )
    
    # --- Test Scenario 2: Missing parameter causes TypeError during call ---
    mock_task_instance_2 = MagicMock()
    mock_task_instance_2.request.id = "test-task-typeerror"
    
    # Define the expected TypeError message
    expected_error_message = "mock_processor_signature() missing 1 required positional argument: 'required_param'"
    type_error = TypeError(expected_error_message)
    
    # Set the side_effect to be the TypeError instance directly
    mock_processing_func_2 = MagicMock(side_effect=type_error)
    mock_processing_func_2.__name__ = "mock_typeerror_processing" # Still needed for logging call
    
    mock_db_2 = MagicMock()
    image_id_2 = 4
    user_id_2 = "user-def"
    params_2 = {"wrong_param": 100} # Missing 'required_param'

    # Call the helper function
    result_2 = _process_single_image_with_db(
        task_instance=mock_task_instance_2,
        image_id=image_id_2,
        processing_func=mock_processing_func_2,
        db=mock_db_2,
        user_id=user_id_2,
        params=params_2
    )
    
    assert result_2["image_id"] == 4
    assert result_2["status"] == "failure"
    assert isinstance(result_2["error"], str) 
    # Assert the specific expected error message is present
    assert expected_error_message in result_2["error"]

    # The mock was still called, which triggered the side_effect (TypeError)
    mock_processing_func_2.assert_called_once_with(
        db=mock_db_2, image_id=str(image_id_2), user_id=user_id_2, **params_2
    ) 
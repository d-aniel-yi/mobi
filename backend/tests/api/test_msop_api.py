import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from faker import Faker
from typing import Dict

from app.db import models
from ..utils.user import create_test_user
from app.schemas import MSOPCreate, MSOPStepCreate
from app.crud import crud_msop

fake = Faker()

# Helper function to create a valid mSOP payload
def create_msop_payload(name: str = None, with_target_desc: bool = True):
    name = name or fake.bs()
    
    payload = {
        "name": name,
        "steps": [
            {
                "sequence_order": 1,
                "measurement_tool_type": "distance",
                "custom_label": "Test Distance",
                "instructions": "Measure distance from A to B"
            },
            {
                "sequence_order": 2,
                "measurement_tool_type": "path",
                "custom_label": "Test Path",
                "instructions": "Trace along edge"
            }
        ]
    }
    
    if with_target_desc:
        payload["target_image_description"] = fake.paragraph()
    
    return payload

# --- POST /api/v1/msops/ Tests ---

def test_create_msop_success(client: TestClient, test_user_token_headers: Dict[str, str]) -> None:
    """Test successful mSOP creation."""
    # Arrange: Create payload
    payload = create_msop_payload()
    
    # Act: Post to endpoint
    response = client.post(
        "/api/v1/msops/",
        headers=test_user_token_headers,
        json=payload
    )
    
    # Assert: Check response
    assert response.status_code == 201, f"Failed with response: {response.text}"
    
    # Check response data
    data = response.json()
    assert data["name"] == payload["name"]
    assert data["target_image_description"] == payload["target_image_description"]
    assert len(data["steps"]) == 2
    assert data["steps"][0]["sequence_order"] == 1
    assert data["steps"][0]["custom_label"] == "Test Distance"
    assert data["steps"][1]["sequence_order"] == 2
    assert data["steps"][1]["custom_label"] == "Test Path"
    
    # Verify ID is returned
    assert "id" in data
    assert data["id"] is not None

def test_create_msop_without_auth(client: TestClient) -> None:
    """Test mSOP creation fails without authentication."""
    # Arrange: Create payload
    payload = create_msop_payload()
    
    # Act: Post to endpoint without auth headers
    response = client.post("/api/v1/msops/", json=payload)
    
    # Assert: Check response
    assert response.status_code == 401, f"Expected 401, got {response.status_code}"

def test_create_msop_without_steps(client: TestClient, test_user_token_headers: Dict[str, str]) -> None:
    """Test mSOP creation fails when no steps are provided (SC10)."""
    # Arrange: Create payload without steps
    payload = {
        "name": fake.bs(),
        "target_image_description": fake.paragraph(),
        "steps": []  # Empty steps array
    }
    
    # Act: Post to endpoint
    response = client.post(
        "/api/v1/msops/",
        headers=test_user_token_headers,
        json=payload
    )
    
    # Assert: Check response (should fail with 400 Bad Request)
    assert response.status_code == 400
    assert "must have at least one step" in response.text.lower()

def test_create_msop_duplicate_sequence(client: TestClient, test_user_token_headers: Dict[str, str]) -> None:
    """Test mSOP creation fails with duplicate sequence numbers (SC11)."""
    # Arrange: Create payload with duplicate sequence numbers
    payload = {
        "name": fake.bs(),
        "target_image_description": fake.paragraph(),
        "steps": [
            {
                "sequence_order": 1,
                "measurement_tool_type": "distance",
                "custom_label": "Distance 1"
            },
            {
                "sequence_order": 1,  # Duplicate sequence_order
                "measurement_tool_type": "path",
                "custom_label": "Path 1"
            }
        ]
    }
    
    # Act: Post to endpoint
    response = client.post(
        "/api/v1/msops/",
        headers=test_user_token_headers,
        json=payload
    )
    
    # Assert: Check response (should fail with 400 Bad Request)
    assert response.status_code == 400
    assert "sequence numbers" in response.text.lower() and "unique" in response.text.lower()

# --- GET /api/v1/msops/ Tests ---

def test_read_msops_success(client: TestClient, db: Session, test_user_token_headers: Dict[str, str], test_user: models.User) -> None:
    """Test successful retrieval of user's mSOPs."""
    # Arrange: Create some mSOPs for the test user
    for i in range(3):
        msop_in = MSOPCreate(
            name=f"Test mSOP {i}",
            target_image_description=f"Description {i}",
            steps=[MSOPStepCreate(sequence_order=1, measurement_tool_type="distance", custom_label=f"Step {i}")]
        )
        # Use model_dump() instead of dict() for Pydantic v2 compatibility
        crud_msop.create_msop(db=db, msop=msop_in, owner_id=test_user.id)
    
    # Act: Get the user's mSOPs
    response = client.get("/api/v1/msops/", headers=test_user_token_headers)
    
    # Assert: Check response
    assert response.status_code == 200
    
    # Check data
    data = response.json()
    assert len(data) == 3
    for i, msop in enumerate(data):
        assert msop["name"].startswith("Test mSOP")
        assert "id" in msop
        assert "steps" in msop
        assert len(msop["steps"]) == 1

def test_read_msops_without_auth(client: TestClient) -> None:
    """Test mSOP listing fails without authentication."""
    # Act: Get mSOPs without auth headers
    response = client.get("/api/v1/msops/")
    
    # Assert: Check response (ensuring 401 Unauthorized since router requires auth)
    # Apparently the router is set to return 401 (Unauthorized) for unauthenticated requests
    assert response.status_code == 401, f"Expected 401, got {response.status_code}"

def test_read_msops_empty(client: TestClient, db: Session, test_user_token_headers: Dict[str, str]) -> None:
    """Test listing when user has no mSOPs."""
    # Arrange: Use a fresh user with no mSOPs (relying on transaction isolation)
    
    # Act: Get mSOPs
    response = client.get("/api/v1/msops/", headers=test_user_token_headers)
    
    # Assert: Check response
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) == 0  # Empty list expected

# --- GET /api/v1/msops/{msop_id} Tests ---

def test_read_msop_success(client: TestClient, db: Session, test_user_token_headers: Dict[str, str], test_user: models.User) -> None:
    """Test successful retrieval of a specific mSOP."""
    # Arrange: Create an mSOP for the test user
    msop_name = "Test Single mSOP"
    msop_in = MSOPCreate(
        name=msop_name,
        target_image_description="Test description",
        steps=[
            MSOPStepCreate(sequence_order=1, measurement_tool_type="distance", custom_label="Step 1"),
            MSOPStepCreate(sequence_order=2, measurement_tool_type="path", custom_label="Step 2")
        ]
    )
    # Use model_dump() for Pydantic v2 compatibility, applied in crud_msop.create_msop now
    created_msop = crud_msop.create_msop(db=db, msop=msop_in, owner_id=test_user.id)
    
    # Act: Get the specific mSOP
    response = client.get(f"/api/v1/msops/{created_msop.id}", headers=test_user_token_headers)
    
    # Assert: Check response
    assert response.status_code == 200
    
    # Check data
    data = response.json()
    assert data["name"] == msop_name
    assert data["id"] == str(created_msop.id)  # Assumes ID is returned as string in the API
    assert len(data["steps"]) == 2
    assert data["steps"][0]["sequence_order"] == 1
    assert data["steps"][1]["sequence_order"] == 2

def test_read_msop_not_found(client: TestClient, test_user_token_headers: Dict[str, str]) -> None:
    """Test retrieval of a non-existent mSOP."""
    # Arrange: Generate a random ID (assuming UUID format)
    non_existent_id = fake.uuid4()
    
    # Act: Try to get the non-existent mSOP
    response = client.get(f"/api/v1/msops/{non_existent_id}", headers=test_user_token_headers)
    
    # Assert: Check response
    assert response.status_code == 404
    assert "not found" in response.text.lower()

def test_read_msop_unauthorized(client: TestClient, db: Session, test_user_token_headers: Dict[str, str]) -> None:
    """Test retrieval of an mSOP owned by another user."""
    # Arrange: Create a different user and an mSOP
    other_user = create_test_user(db, username="otheruser")
    msop_in = MSOPCreate(
        name="Other User's mSOP",
        steps=[MSOPStepCreate(sequence_order=1, measurement_tool_type="distance")]
    )
    # Use model_dump() for Pydantic v2 compatibility, applied in crud_msop.create_msop now
    other_msop = crud_msop.create_msop(db=db, msop=msop_in, owner_id=other_user.id)
    
    # Act: Try to get the other user's mSOP
    response = client.get(f"/api/v1/msops/{other_msop.id}", headers=test_user_token_headers)
    
    # Assert: Check response
    assert response.status_code == 403  # Forbidden
    assert "not authorized" in response.text.lower()

def test_read_msop_admin_can_access_others(client: TestClient, db: Session, test_admin_token_headers: Dict[str, str], test_user: models.User) -> None:
    """Test that admin users can access mSOPs owned by other users."""
    # Arrange: Create an mSOP for the regular test user
    msop_in = MSOPCreate(
        name="Regular User's mSOP",
        steps=[MSOPStepCreate(sequence_order=1, measurement_tool_type="distance")]
    )
    # Use model_dump() for Pydantic v2 compatibility, applied in crud_msop.create_msop now
    user_msop = crud_msop.create_msop(db=db, msop=msop_in, owner_id=test_user.id)
    
    # Act: Admin tries to get the regular user's mSOP
    response = client.get(f"/api/v1/msops/{user_msop.id}", headers=test_admin_token_headers)
    
    # Assert: Check response
    assert response.status_code == 200  # Admin should be able to access it
    data = response.json()
    assert data["name"] == "Regular User's mSOP"
    assert data["owner_id"] == str(test_user.id)  # Verify it's actually the regular user's mSOP 
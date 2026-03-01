import pytest
from sqlalchemy.orm import Session
from faker import Faker

from app.crud import crud_msop
from app.schemas import MSOPCreate, MSOPStepCreate
from app.db import models
from ..utils.user import create_test_user

fake = Faker()


def test_create_msop(db: Session) -> None:
    """Test creating an mSOP with steps."""
    # Arrange: Create an owner user
    owner = create_test_user(db)
    owner_id = owner.id

    # Arrange: Define mSOP data
    msop_name = fake.bs()
    msop_desc = fake.sentence()
    steps_data = [
        MSOPStepCreate(sequence_order=1, measurement_tool_type="distance", custom_label="Length"),
        MSOPStepCreate(sequence_order=2, measurement_tool_type="path", custom_label="Profile", instructions=fake.paragraph()),
    ]
    msop_in = MSOPCreate(name=msop_name, target_image_description=msop_desc, steps=steps_data)

    # Act: Create the mSOP using the CRUD function
    created_msop = crud_msop.create_msop(db=db, msop=msop_in, owner_id=owner_id)

    # Assert: Check the created mSOP
    assert created_msop is not None
    assert created_msop.name == msop_name
    assert created_msop.target_image_description == msop_desc
    assert created_msop.owner_id == owner_id
    assert created_msop.id is not None

    # Assert: Check the steps
    assert len(created_msop.steps) == 2
    # Steps should be ordered by sequence_order (defined in model relationship)
    assert created_msop.steps[0].sequence_order == 1
    assert created_msop.steps[0].measurement_tool_type == "distance"
    assert created_msop.steps[0].custom_label == "Length"
    assert created_msop.steps[0].msop_id == created_msop.id
    assert created_msop.steps[1].sequence_order == 2
    assert created_msop.steps[1].measurement_tool_type == "path"
    assert created_msop.steps[1].custom_label == "Profile"
    assert created_msop.steps[1].instructions is not None
    assert created_msop.steps[1].msop_id == created_msop.id

def test_get_msop(db: Session) -> None:
    """Test getting a single mSOP by ID."""
    # Arrange: Create an owner and an mSOP
    owner = create_test_user(db)
    msop_name = fake.bs()
    steps_data = [MSOPStepCreate(sequence_order=1, measurement_tool_type="area", custom_label="Area")]
    msop_in = MSOPCreate(name=msop_name, steps=steps_data)
    created_msop = crud_msop.create_msop(db=db, msop=msop_in, owner_id=owner.id)

    # Act: Retrieve the mSOP by ID
    retrieved_msop = crud_msop.get_msop(db=db, msop_id=created_msop.id)

    # Assert: Check if the retrieved mSOP matches the created one
    assert retrieved_msop is not None
    assert retrieved_msop.id == created_msop.id
    assert retrieved_msop.name == msop_name
    assert retrieved_msop.owner_id == owner.id
    assert len(retrieved_msop.steps) == 1
    assert retrieved_msop.steps[0].custom_label == "Area"

def test_get_msop_not_found(db: Session) -> None:
    """Test getting a non-existent mSOP."""
    # Arrange: Define a non-existent ID (assuming UUIDs or large ints)
    non_existent_id = fake.uuid4()
    # Act: Try to retrieve the mSOP
    retrieved_msop = crud_msop.get_msop(db=db, msop_id=non_existent_id)
    # Assert: Ensure None is returned
    assert retrieved_msop is None

def test_get_msops_by_owner(db: Session) -> None:
    """Test getting mSOPs filtered by owner."""
    # Arrange: Create two users and some mSOPs
    owner1 = create_test_user(db, username="owner1")
    owner2 = create_test_user(db, username="owner2")

    msop1_owner1 = crud_msop.create_msop(db, MSOPCreate(name="m1o1", steps=[MSOPStepCreate(sequence_order=1, measurement_tool_type="d")]), owner1.id)
    msop2_owner1 = crud_msop.create_msop(db, MSOPCreate(name="m2o1", steps=[MSOPStepCreate(sequence_order=1, measurement_tool_type="p")]), owner1.id)
    msop1_owner2 = crud_msop.create_msop(db, MSOPCreate(name="m1o2", steps=[MSOPStepCreate(sequence_order=1, measurement_tool_type="a")]), owner2.id)

    # Act: Retrieve mSOPs for owner1
    msops_owner1 = crud_msop.get_msops_by_owner(db=db, owner_id=owner1.id)

    # Assert: Check if only owner1's mSOPs are returned
    assert len(msops_owner1) == 2
    assert {m.id for m in msops_owner1} == {msop1_owner1.id, msop2_owner1.id}
    assert msop1_owner2.id not in {m.id for m in msops_owner1}

    # Act: Retrieve mSOPs for owner2
    msops_owner2 = crud_msop.get_msops_by_owner(db=db, owner_id=owner2.id)

    # Assert: Check if only owner2's mSOPs are returned
    assert len(msops_owner2) == 1
    assert msops_owner2[0].id == msop1_owner2.id

# TODO: Add tests for get_all_msops (consider pagination)
# TODO: Add tests for update_msop and delete_msop when implemented 
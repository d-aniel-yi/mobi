"""Helper functions for mSOP testing."""

from sqlalchemy.orm import Session
from faker import Faker

from app.db import models
from app.schemas import MSOPCreate, MSOPStepCreate

fake = Faker()

def create_test_msop(
    db: Session,
    owner_id: str,
    name: str = None,
    with_steps: bool = True,
    num_steps: int = 2
) -> models.MSOP:
    """Create a test mSOP in the database."""
    name = name or fake.bs()
    
    # Create an mSOP with or without steps as requested
    msop = models.MSOP(
        name=name,
        target_image_description=fake.paragraph(),
        owner_id=owner_id
    )
    
    db.add(msop)
    db.flush()  # Flush to get the ID
    
    # Add steps if requested
    if with_steps:
        for i in range(num_steps):
            step = models.MSOPStep(
                msop_id=msop.id,
                sequence_order=i+1,
                measurement_tool_type="distance" if i % 2 == 0 else "path",
                custom_label=f"Test Step {i+1}",
                instructions=fake.paragraph()
            )
            db.add(step)
    
    db.commit()
    db.refresh(msop)
    return msop 
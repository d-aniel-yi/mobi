from sqlalchemy.orm import Session, selectinload
from sqlalchemy import select, func
from typing import List, Optional

from app.db.models import MSOP, MSOPStep, User
# Use specific schema imports
from app.schemas.msop import MSOPCreate, MSOPUpdate, MSOPListItem, MSOPStepCreate

# --- Standalone CRUD Functions for MSOP --- #

def get_msop(db: Session, msop_id: str) -> Optional[MSOP]:
    """Gets a single mSOP by ID, eagerly loading its steps."""
    statement = select(MSOP).where(MSOP.id == msop_id).options(selectinload(MSOP.steps))
    # Use .first() for potentially one result
    return db.scalars(statement).first()

def get_multi_msop_by_owner(
    db: Session, *, owner_id: str, skip: int = 0, limit: int = 100
) -> List[MSOP]:
    """Gets multiple MSOPs for an owner, including full step details."""
    statement = (
        select(MSOP)
        .where(MSOP.owner_id == owner_id)
        .options(selectinload(MSOP.steps)) # Eager load steps
        .offset(skip)
        .limit(limit)
        .order_by(MSOP.name)
    )
    # Use .unique().all() for multiple results with eager loading
    return db.scalars(statement).unique().all()

def get_multi_msop_by_owner_list_item(
    db: Session, *, owner_id: str, skip: int = 0, limit: int = 100
) -> List[MSOPListItem]:
    """Gets multiple MSOPs for an owner, formatted as list items with step counts and owner username."""
    statement = (
        select(
            MSOP.id,
            MSOP.name,
            MSOP.target_image_description,
            MSOP.owner_id,
            MSOP.created_at,
            MSOP.updated_at,
            User.username.label("owner_username"), # Select username from joined User table
            func.count(MSOPStep.id).label("step_count")
        )
        .select_from(MSOP)
        .join(User, MSOP.owner_id == User.id) # Join MSOP with User
        .outerjoin(MSOPStep, MSOP.id == MSOPStep.msop_id)
        .where(MSOP.owner_id == owner_id)
        .group_by(MSOP.id, User.username) # Group by user username as well
        .order_by(MSOP.name)
        .offset(skip)
        .limit(limit)
    )
    # Execute returns Row objects, use .mappings().all() to get dict-like objects
    results = db.execute(statement).mappings().all()
    # Construct Pydantic models from the result dictionaries
    return [MSOPListItem(**result) for result in results]

def create_msop_with_owner(db: Session, *, obj_in: MSOPCreate, owner: User) -> MSOP:
    """Creates an MSOP and its steps, associating it with an owner."""
    # Exclude steps from the initial MSOP creation data
    msop_data = obj_in.model_dump(exclude={"steps"})
    db_obj = MSOP(**msop_data, owner_id=owner.id)
    db.add(db_obj)
    # Flush to assign an ID to db_obj before creating steps
    db.flush()

    # Create steps if provided in the input schema
    if obj_in.steps:
        for step_in in obj_in.steps:
            # Create MSOPStep from its Pydantic schema, linking to the MSOP
            db_step = MSOPStep(**step_in.model_dump(), msop_id=db_obj.id)
            db.add(db_step)
        # Flush steps to DB before final commit
        db.flush()

    db.commit()
    # Refresh the MSOP object to load relationships like steps correctly
    db.refresh(db_obj)
    return db_obj

def update_msop(db: Session, *, db_obj: MSOP, obj_in: MSOPUpdate | dict) -> MSOP:
    """Updates an MSOP's scalar fields. Does not update steps."""
    if isinstance(obj_in, dict):
        update_data = obj_in
    else:
        # Get fields to update from the Pydantic model, excluding unset ones
        update_data = obj_in.model_dump(exclude_unset=True)

    # Update the SQLAlchemy model instance fields
    for field, value in update_data.items():
        setattr(db_obj, field, value)

    db.add(db_obj) # Add the updated object to the session
    db.commit()
    db.refresh(db_obj) # Refresh to get any DB-side changes
    return db_obj

def remove_msop(db: Session, *, id: str) -> MSOP | None:
    """Deletes an MSOP by its ID. Returns the deleted object or None."""
    # Fetch the object using Session.get for primary key lookup
    obj = db.get(MSOP, id)
    if obj:
        db.delete(obj)
        db.commit()
    return obj

# --- Standalone CRUD Functions for MSOPStep --- #
# (Placeholder: Add functions here later if needed for step-specific operations)
# e.g., add_step_to_msop, update_msop_step, remove_msop_step


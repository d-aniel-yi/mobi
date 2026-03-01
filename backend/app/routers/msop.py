from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app import schemas # Keep schemas import
from app.crud import crud_msop # <-- Import crud_msop directly
from app.db import models # Import models from the correct subpackage db
from app.db.database import get_db
from app.core import security # Assuming you have current_user dependency here
from app.core.enums import UserRole # Import UserRole

router = APIRouter(
    tags=["msops"], # Tag for API documentation
    dependencies=[Depends(security.get_current_active_user)], # Add authentication dependency
)

@router.post("/", response_model=schemas.MSOP, status_code=status.HTTP_201_CREATED)
def create_msop_endpoint(
    msop: schemas.MSOPCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user) # Get current user
):
    """
    Create a new mSOP owned by the current user.

    Requires authentication.
    Metrology Engineers or Admins can create mSOPs.
    """
    # Authorization check: Only allow Engineers or Admins
    if current_user.role not in [UserRole.ENGINEER, UserRole.ADMIN]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to create mSOPs"
        )

    # Validation: Ensure at least one step is provided
    if not msop.steps:
         raise HTTPException(
             status_code=status.HTTP_400_BAD_REQUEST,
             detail="An mSOP must have at least one step.",
         )

    # Validation: Ensure sequence numbers are unique within this mSOP
    sequence_numbers = [step.sequence_order for step in msop.steps]
    if len(sequence_numbers) != len(set(sequence_numbers)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sequence numbers for steps must be unique within an mSOP.",
        )

    # Call the corrected CRUD function, passing the owner object
    return crud_msop.create_msop_with_owner(db=db, obj_in=msop, owner=current_user)

# Endpoint to get MSOPs as ListItems (name, desc, count) - Story 1.3 SC2
@router.get("/list", response_model=List[schemas.MSOPListItem])
def read_msops_list(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user) # Require auth
):
    """
    Retrieve mSOPs owned by the current user, formatted for list display.
    Only Metrology Engineers or Admins can view the list.
    """
    # Authorization check
    if current_user.role not in [UserRole.ENGINEER, UserRole.ADMIN]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to view mSOP list"
        )
    # Call the specific CRUD function for list items
    msops = crud_msop.get_multi_msop_by_owner_list_item(
        db, owner_id=current_user.id, skip=skip, limit=limit
    )
    return msops

# Endpoint to get full MSOP details including steps - Story 1.3 SC3
@router.get("/{msop_id}", response_model=schemas.MSOP)
def read_msop_details(
    msop_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user) # Require auth
):
    """
    Retrieve a specific mSOP by its ID, including all steps.
    Checks ownership or admin role.
    """
    db_msop = crud_msop.get_msop(db, msop_id=msop_id)
    if db_msop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="mSOP not found")

    # Check ownership or admin role
    is_owner = db_msop.owner_id == current_user.id
    is_admin = current_user.role == UserRole.ADMIN
    if not is_owner and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this mSOP"
        )
    return db_msop

# Endpoint to update MSOP details (name, target_desc) - Story 1.3 SC6
@router.put("/{msop_id}", response_model=schemas.MSOP)
def update_msop_endpoint(
    msop_id: str,
    msop_in: schemas.MSOPUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Update an mSOP's name or target image description.
    Only the owner or an admin can update.
    Does not update steps.
    """
    db_msop = crud_msop.get_msop(db, msop_id=msop_id)
    if db_msop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="mSOP not found")

    # Check ownership or admin role
    is_owner = db_msop.owner_id == current_user.id
    is_admin = current_user.role == UserRole.ADMIN
    if not is_owner and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to update this mSOP"
        )

    # Call the update CRUD function
    updated_msop = crud_msop.update_msop(db=db, db_obj=db_msop, obj_in=msop_in)
    return updated_msop

# Endpoint to delete an MSOP - Story 1.3 SC9
@router.delete("/{msop_id}", response_model=schemas.MSOP)
def delete_msop_endpoint(
    msop_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Delete an mSOP.
    Only the owner or an admin can delete.
    (Add check for active tasks later - SC11)
    """
    db_msop = crud_msop.get_msop(db, msop_id=msop_id) # Fetch first to check ownership
    if db_msop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="mSOP not found")

    # Check ownership or admin role
    is_owner = db_msop.owner_id == current_user.id
    is_admin = current_user.role == UserRole.ADMIN
    if not is_owner and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to delete this mSOP"
        )

    # TODO: Add check here to prevent deletion if used in active tasks (Story 1.3 - SC11)

    # Call the remove CRUD function
    deleted_msop = crud_msop.remove_msop(db=db, id=msop_id)
    if deleted_msop is None: # Should not happen if fetch worked, but good practice
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="mSOP not found during deletion")

    return deleted_msop # Return the deleted object

# Need endpoints for uploading/managing visual aids (Story 1.3 SC3, SC6)
# Need endpoints for managing MSOP steps individually (add, update, remove)

# Add PUT, DELETE, and potentially step-specific endpoints later
# Need endpoint for uploading visual aids (Step 5.SC5)
# Consider adding PUT /msops/{msop_id}/steps/{step_id} or similar for granular updates 
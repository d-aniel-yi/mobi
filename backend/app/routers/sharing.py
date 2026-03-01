from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db import models
from app.schemas import sharing as schemas
from app.crud import crud_sharing, crud_user
from app.utils.path_utils import normalize_relative_path
from app.core import security

router = APIRouter(
    prefix="/api/v1/sharing",
    tags=["sharing"],
    responses={404: {"description": "Not found"}},
)

@router.post("/folders", response_model=schemas.ShareResponse, status_code=status.HTTP_201_CREATED)
def share_folder_with_user(
    share_request: schemas.ShareFolderRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Share a folder (and its contents) owned by the current user with another user.
    This creates non-task-related SharedImageAccess records.
    """
    # Verify the grantee user exists
    grantee = crud_user.get_user(db, share_request.grantee_user_id)
    if not grantee:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID {share_request.grantee_user_id} not found"
        )
        
    if grantee.id == current_user.id:
         raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot share a folder with yourself"
        )

    # Normalize folder path to match DB format
    normalized_folder_path = normalize_relative_path(share_request.folder_path)

    # Call CRUD function to create shares
    created_shares = crud_sharing.create_folder_share(
        db=db,
        folder_path=normalized_folder_path,
        grantee_user_id=share_request.grantee_user_id,
        granter_user_id=current_user.id
    )
    
    if not created_shares:
        # This could mean the folder was empty or shares already existed
        # Check if images exist to differentiate
        images_exist = crud_sharing.get_images_in_folder(db, current_user.id, normalized_folder_path)
        if not images_exist:
            detail_msg = f"Folder '{normalized_folder_path or '/'}' not found or is empty."
        else:
            detail_msg = f"Folder '{normalized_folder_path or '/'}' may already be shared with user {grantee.username}."
        return schemas.ShareResponse(detail=detail_msg, shares_created=0)
        
    return schemas.ShareResponse(
        detail=f"Folder '{normalized_folder_path or '/'}' shared successfully with {grantee.username}.",
        shares_created=len(created_shares)
    )

@router.delete("/folders", response_model=schemas.ShareResponse, status_code=status.HTTP_200_OK)
def unshare_folder_for_user(
    unshare_request: schemas.ShareFolderRequest, # Use the same schema for identifying folder/user
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Remove a user's access (simple share only) to a folder owned by the current user.
    Only revokes non-task-related shares.
    """
    # Verify the grantee user exists (optional, but good for user feedback)
    grantee = crud_user.get_user(db, unshare_request.grantee_user_id)
    if not grantee:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID {unshare_request.grantee_user_id} not found"
        )
        
    # Normalize folder path to match DB format
    normalized_folder_path = normalize_relative_path(unshare_request.folder_path)

    # Call CRUD function to remove shares
    removed_count = crud_sharing.remove_folder_share(
        db=db,
        folder_path=normalized_folder_path,
        grantee_user_id=unshare_request.grantee_user_id,
        granter_user_id=current_user.id
    )
    
    if removed_count == 0:
        # Check if the folder exists/has images to give better feedback
        images_exist = crud_sharing.get_images_in_folder(db, current_user.id, normalized_folder_path)
        if not images_exist:
            detail_msg = f"Folder '{normalized_folder_path or '/'}' not found or is empty."
        else:
            detail_msg = f"No active simple share found for folder '{normalized_folder_path or '/'}' with user {grantee.username}."
        return schemas.ShareResponse(detail=detail_msg, shares_removed=0)
        
    return schemas.ShareResponse(
        detail=f"Access to folder '{normalized_folder_path or '/'}' revoked successfully for {grantee.username}.",
        shares_removed=removed_count
    ) 
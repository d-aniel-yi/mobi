from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_, delete

from app.db import models

def get_images_in_folder(db: Session, user_id: str, folder_path: str) -> List[models.Image]:
    """Helper function to get images owned by a user within a specific folder path."""
    if folder_path == "":
        image_query = db.query(models.Image).filter(
            models.Image.user_id == user_id,
            or_(
                models.Image.relative_path == None,
                models.Image.relative_path == ''
            ),
            models.Image.is_deleted == False
        )
    else:
        folder_prefix = folder_path + '/'
        # Match images directly in the folder (relative_path == folder_path)
        # OR in any subfolder (relative_path starts with folder_path + '/')
        image_query = db.query(models.Image).filter(
            models.Image.user_id == user_id,
            or_(
                models.Image.relative_path == folder_path,
                models.Image.relative_path.like(f"{folder_prefix}%")
            ),
            models.Image.is_deleted == False
        )
    return image_query.all()

def create_folder_share(db: Session, *, folder_path: str, grantee_user_id: str, granter_user_id: str) -> List[models.SharedImageAccess]:
    """
    Grants a user access to all images within a specific folder owned by the granter.
    Creates SharedImageAccess records with task_id=None.

    Args:
        db: Database session.
        folder_path: The relative path of the folder to share.
        grantee_user_id: The ID of the user receiving access.
        granter_user_id: The ID of the user granting access (folder owner).

    Returns:
        A list of the created SharedImageAccess records.
    """
    # 1. Find images in the folder owned by the granter
    images_to_share = get_images_in_folder(db, granter_user_id, folder_path)
    
    if not images_to_share:
        # Maybe raise an error or return empty list depending on desired behavior
        return [] 

    # 2. Check if shares already exist for this user/folder (optional but good practice)
    #    For simplicity, we might just create duplicates and rely on retrieval logic to handle them,
    #    or add a unique constraint to the model.
    #    Let's proceed without the check for now.

    # 3. Create SharedImageAccess records
    share_records = []
    for image in images_to_share:
        # Check if this specific share already exists to prevent duplicates
        existing_share = db.query(models.SharedImageAccess).filter(
            models.SharedImageAccess.image_id == image.id,
            models.SharedImageAccess.user_id == grantee_user_id,
            models.SharedImageAccess.task_id == None # Only check for non-task shares
        ).first()
        
        if not existing_share:
            share_records.append(
                models.SharedImageAccess(
                    image_id=image.id,
                    user_id=grantee_user_id,          # Grant access to the grantee
                    granted_by_user_id=granter_user_id, # Track who granted
                    task_id=None                      # Mark as a simple share (no task)
                )
            )
            
    if not share_records:
        # All shares might already exist
        return []

    db.add_all(share_records)
    db.commit()
    # Refresh objects if needed, but returning might be sufficient
    # for record in share_records: 
    #     db.refresh(record)
    return share_records

def remove_folder_share(db: Session, *, folder_path: str, grantee_user_id: str, granter_user_id: str) -> int:
    """
    Removes a user's access (simple share only) to images within a specific folder.
    Only removes SharedImageAccess records where task_id is None.

    Args:
        db: Database session.
        folder_path: The relative path of the folder being unshared.
        grantee_user_id: The ID of the user whose access is being revoked.
        granter_user_id: The ID of the user revoking access (should be folder owner).

    Returns:
        The number of share records deleted.
    """
    # 1. Find images in the folder owned by the granter (to identify relevant image_ids)
    images_in_folder = get_images_in_folder(db, granter_user_id, folder_path)
    image_ids = [img.id for img in images_in_folder]

    if not image_ids:
        return 0

    # 2. Delete SharedImageAccess records matching the criteria
    #    Use sqlalchemy.delete for potentially better performance on bulk deletes
    delete_stmt = (
        delete(models.SharedImageAccess)
        .where(
            models.SharedImageAccess.image_id.in_(image_ids),
            models.SharedImageAccess.user_id == grantee_user_id,
            models.SharedImageAccess.granted_by_user_id == granter_user_id, # Ensure only the granter can revoke
            models.SharedImageAccess.task_id == None # IMPORTANT: Only revoke non-task shares
        )
    )
    
    result = db.execute(delete_stmt)
    db.commit()
    
    return result.rowcount # Number of rows affected by the delete 
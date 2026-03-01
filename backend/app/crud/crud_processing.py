from sqlalchemy.orm import Session
from typing import List, Optional

from app.db import models
from app.schemas import processing as processing_schema # Assuming schemas/processing.py exists

def create_processing_result(db: Session, result: processing_schema.ProcessingResultCreate, image_id: str, user_id: str) -> models.ProcessingResult:
    """Creates a new processing result associated with the user and image."""
    # Optional: Verify user owns the image
    image = db.query(models.Image).filter(models.Image.id == image_id, models.Image.user_id == user_id).first()
    if not image:
        # Handle error: Image not found or not owned by user
        # Example: raise HTTPException(status_code=404, detail="Image not found or access denied")
        pass # Or raise error

    db_result = models.ProcessingResult(
        **result.model_dump(),
        image_id=image_id, 
        user_id=user_id
    )
    db.add(db_result)
    db.commit()
    db.refresh(db_result)
    return db_result

def get_processing_result(db: Session, result_id: str, user_id: str) -> Optional[models.ProcessingResult]:
    """Gets a specific processing result by ID, ensuring user ownership."""
    return db.query(models.ProcessingResult).filter(
        models.ProcessingResult.id == result_id,
        models.ProcessingResult.user_id == user_id
    ).first()

def get_processing_results_for_image(db: Session, image_id: str, user_id: str) -> List[models.ProcessingResult]:
    """Gets all processing results for a specific image owned by the user."""
    # Verify user owns the image
    image = db.query(models.Image).filter(models.Image.id == image_id, models.Image.user_id == user_id).first()
    if not image:
        return [] # Or raise error
        
    return db.query(models.ProcessingResult).filter(
        models.ProcessingResult.image_id == image_id,
        models.ProcessingResult.user_id == user_id # Redundant check, but clear
    ).all()

def delete_processing_result(db: Session, result_id: str, user_id: str) -> Optional[models.ProcessingResult]:
    """Deletes a processing result, ensuring ownership."""
    db_result = get_processing_result(db, result_id, user_id)
    if not db_result:
        return None
        
    db.delete(db_result)
    db.commit()
    return db_result 
from sqlalchemy.orm import Session
from faker import Faker # Using Faker for random usernames

from app.db import models
from app.core import security
from app.schemas import UserCreate

fake = Faker()

def create_test_user(
    db: Session,
    username: str | None = None,
    password: str = "testpassword",
    is_active: bool = True,
    is_admin: bool = False
) -> models.User:
    """Helper function to create a user in the database for testing."""
    if username is None:
        username = fake.user_name() # Generate a random username if not provided

    hashed_password = security.get_password_hash(password)
    db_user = models.User(
        username=username,
        hashed_password=hashed_password,
        is_active=is_active,
        is_admin=is_admin
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user 
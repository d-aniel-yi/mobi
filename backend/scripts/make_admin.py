import sys
import argparse
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.db.models import User


def promote_to_admin(username: str) -> bool:
    """
    Promote a user to admin role.
    
    Args:
        username: Username of the user to promote
        
    Returns:
        True if successful, False otherwise
    """
    db = SessionLocal()
    try:
        # Find user by username
        user = db.query(User).filter(User.username == username).first()
        
        if not user:
            print(f"User '{username}' not found.")
            return False
            
        # Check if already admin
        if user.is_admin:
            print(f"User '{username}' is already an admin.")
            return True
            
        # Promote to admin
        user.is_admin = True
        db.commit()
        print(f"User '{username}' has been promoted to admin.")
        return True
    except Exception as e:
        db.rollback()
        print(f"Error promoting user: {e}")
        return False
    finally:
        db.close()


def main():
    """
    Command-line utility to promote users to admin role.
    """
    parser = argparse.ArgumentParser(description="Promote a user to admin role")
    parser.add_argument("username", help="Username of the user to promote")
    
    args = parser.parse_args()
    
    result = promote_to_admin(args.username)
    sys.exit(0 if result else 1)


if __name__ == "__main__":
    main() 
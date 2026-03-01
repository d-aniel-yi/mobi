import os
import sys
from alembic.config import Config
from alembic import command

# Get the base directory of the application
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

def run_migrations():
    """
    Apply all pending database migrations using Alembic.
    """
    try:
        # Get the Alembic configuration
        alembic_cfg = Config(os.path.join(BASE_DIR, "alembic.ini"))
        
        # Run the migration
        print("Applying database migrations...")
        command.upgrade(alembic_cfg, "head")
        
        print("Migrations applied successfully!")
        return True
    except Exception as e:
        print(f"Error applying migrations: {e}")
        return False

if __name__ == "__main__":
    success = run_migrations()
    sys.exit(0 if success else 1) 
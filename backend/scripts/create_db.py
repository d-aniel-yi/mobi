import sys
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError, ProgrammingError
from time import sleep
import enum # Import enum

from app.db.database import Base, engine # Import Base and engine from your database setup
from app.db import models # Import your models to ensure they are registered with Base
from app.core.config import get_settings

def reset_database():
    """
    Drops and recreates all tables defined in the SQLAlchemy Base metadata.
    WARNING: This will delete all data.
    """
    settings = get_settings()
    db_url = settings.get_database_url # Use the property to get the URL
    
    if settings.DB_TYPE.lower() != "postgresql":
        print(f"Error: Script configured for PostgreSQL, but DB_TYPE is '{settings.DB_TYPE}'. Aborting.")
        sys.exit(1)

    print(f"Attempting to connect to database: {db_url}")
    
    try:
        # The engine imported from database.py should already be configured
        # Try connecting
        with engine.connect() as connection:
            print("Database connection successful.")

    except OperationalError as e:
        print(f"Database connection failed: {e}")
        print("Please ensure the PostgreSQL server is running and the database exists.")
        # Optionally, attempt to create the database if it doesn't exist (like the original script did)
        # This requires connecting to the default 'postgres' db first.
        sys.exit(1)
    except Exception as e:
        print(f"An unexpected error occurred during connection: {e}")
        sys.exit(1)

    confirm = input(
        f"WARNING: This will DROP/CREATE ALL TABLES in database: {db_url}\n" 
        "ALL DATA in affected tables WILL BE DELETED. Continue? (yes/no): "
    )

    if confirm.lower() != 'yes':
        print("Aborting database reset.")
        sys.exit(0)

    with engine.connect() as connection:
        with connection.begin(): # Start transaction
            print("--- DROPPING ALL TABLES DEFINED IN METADATA ---")
            try:
                Base.metadata.drop_all(bind=engine)
                print("Tables dropped.")
            except Exception as e:
                print(f"Error dropping tables: {e}")
                raise # Re-raise to abort and indicate failure

            print("--- CREATING ALL TABLES DEFINED IN METADATA ---")
            try:
                Base.metadata.create_all(bind=engine)
                print("Tables created successfully.")
            except Exception as e:
                print(f"Error creating tables: {e}")
                raise # Re-raise to abort and indicate failure

    print("Database table reset complete.")

if __name__ == "__main__":
    reset_database() 
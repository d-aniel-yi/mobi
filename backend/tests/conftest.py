import os
import sys
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy.exc import ProgrammingError
from typing import Generator, Dict, Any
import logging

# Set up logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

# Debug information
logger.debug(f"Python path: {sys.path}")
logger.debug(f"Current working directory: {os.getcwd()}")
logger.debug(f"Files in current directory: {os.listdir('.')}")

# --- Prepare Test Environment ---

# 1. Set environment variables for testing *before* importing any app code
os.environ["ENV"] = "test"
os.environ["POSTGRES_SERVER"] = "db-test" # Explicitly set test db host

# 2. Ensure the parent directory is in sys.path
parent_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if parent_dir not in sys.path:
    logger.debug(f"Adding parent directory to sys.path: {parent_dir}")
    sys.path.insert(0, parent_dir)

# 3. Import settings *after* env vars are set, and clear cache
#    This is crucial to ensure test settings override defaults.
try:
    from app.core.config import get_settings
    get_settings.cache_clear() # Force reload with test env vars
    settings = get_settings() # Get the settings instance with test values
    logger.debug("Cleared get_settings cache and loaded test settings.")
    logger.info(f"Test settings loaded: DB_TYPE={settings.DB_TYPE}, POSTGRES_SERVER={settings.POSTGRES_SERVER}")
except ImportError as e:
    logger.error(f"Could not import get_settings: {e}")
    raise
except Exception as e:
    logger.error(f"Error getting settings after clearing cache: {e}")
    raise

# 4. Import other app components *after* setting up the environment
try:
    from app.main import app
    from app.db.database import Base, get_db # get_db dependency override below
    # settings already loaded above
    from app.core import security
    from app.db import models
    logger.debug("Successfully imported app modules")
except ImportError as e:
    logger.error(f"ImportError during app module import: {e}")
    raise

# --- Test Database Configuration ---

# 5. Configure the test database engine and session *using the test settings*
# Use the test database name from settings (should be "metrostudio_test" via .env.test or similar)
test_db_name = settings.POSTGRES_DB
SQLALCHEMY_DATABASE_URL = f"postgresql://{settings.POSTGRES_USER}:{settings.POSTGRES_PASSWORD}@{settings.POSTGRES_SERVER}:{settings.POSTGRES_PORT}/{test_db_name}"

logger.info(f"Using test database URL: {SQLALCHEMY_DATABASE_URL}")

# Create engine and session specifically for tests
engine = create_engine(SQLALCHEMY_DATABASE_URL)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# --- Test Fixtures ---

@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    """Create test database tables before tests run and drop after."""
    global engine, test_db_name # Use the globally defined test engine
    try:
        # Connect to the engine
        with engine.connect() as connection:
            logger.info(f"Dropping all tables in test database '{test_db_name}'...")
            # Drop all tables defined in Base.metadata
            with connection.begin():
                 Base.metadata.drop_all(bind=engine)
            logger.info("Tables dropped.")

            logger.info(f"Creating all tables in test database '{test_db_name}'...")
            # Create all tables defined in Base.metadata
            with connection.begin():
                Base.metadata.create_all(bind=engine)
            logger.info("Tables created.")

    except Exception as e:
        logger.error(f"Error setting up test database '{test_db_name}': {e}")
        logger.error("Please ensure the test database exists and the connection details are correct.")
        # Optionally check the database connection details here again
        logger.error(f"Connection URL used: {SQLALCHEMY_DATABASE_URL}")
        raise

    yield # Run tests

    # Teardown: Optionally drop tables again after tests if needed, though setup usually handles it.
    # with engine.connect() as connection:
    #    logger.info(f"Dropping all tables post-test in '{test_db_name}'...")
    #    with connection.begin():
    #        Base.metadata.drop_all(bind=engine)
    #    logger.info("Post-test table drop complete.")


@pytest.fixture(scope="function")
def db() -> Generator[Session, None, None]:
    """Fixture providing a test database session with transaction rollback."""
    global engine, TestingSessionLocal # Use the globally defined test engine/session
    connection = engine.connect()
    transaction = connection.begin()
    session = TestingSessionLocal(bind=connection)
    logger.debug(f"Test DB session ({id(session)}) created with connection ({id(connection)})")
    try:
        yield session
    finally:
        logger.debug(f"Rolling back transaction for session ({id(session)})")
        session.close()
        # Rollback the transaction to clean up data inserted during the test
        transaction.rollback()
        connection.close()
        logger.debug(f"Test DB session ({id(session)}) closed, transaction rolled back, connection ({id(connection)}) closed")

@pytest.fixture(scope="function", autouse=True)
def override_get_db(db: Session):
    """Override the get_db dependency for tests to use the test session."""
    def _override_get_db():
        logger.debug(f"Overriding get_db to yield test session ({id(db)})")
        yield db
    app.dependency_overrides[get_db] = _override_get_db
    yield
    del app.dependency_overrides[get_db]
    logger.debug("Restored original get_db dependency")

@pytest.fixture(scope="function")
def client() -> Generator[TestClient, None, None]:
    """Return a TestClient instance."""
    global app # Ensure we use the app instance created after env setup
    with TestClient(app) as c:
        yield c

# --- Authentication Fixtures ---

# Define a simple create_test_user function (moved here for clarity)
def create_test_user(db: Session, username: str = None, password: str = "testpassword", is_admin: bool = False, is_active: bool = True) -> models.User:
    """Simple test user creation for tests"""
    if username is None:
        import random
        import string
        username = 'testuser_' + ''.join(random.choices(string.ascii_lowercase + string.digits, k=8))
    
    from app.core.security import get_password_hash
    hashed_password = get_password_hash(password)
    
    user = models.User(
        username=username,
        hashed_password=hashed_password,
        is_admin=is_admin,
        is_active=is_active
    )
    logger.debug(f"Creating test user '{username}' (admin={is_admin}) in session ({id(db)})")
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.debug(f"Created test user '{username}' with id {user.id}")
    return user

@pytest.fixture(scope="function")
def test_user_password() -> str:
    return "testpassword"

@pytest.fixture(scope="function")
def test_user(db: Session, test_user_password) -> models.User:
    """Create and return a regular test user."""
    return create_test_user(db, password=test_user_password, is_admin=False)

@pytest.fixture(scope="function")
def test_admin_user(db: Session, test_user_password) -> models.User:
    """Create and return an admin test user."""
    return create_test_user(db, is_admin=True, username="admin_test", password=test_user_password)

@pytest.fixture(scope="function")
def test_user_token_headers(client: TestClient, test_user: models.User, test_user_password) -> Dict[str, str]:
    """Get authentication token headers for the regular test user."""
    logger.debug(f"Attempting to get token for user: {test_user.username}")
    login_data = {
        "username": test_user.username,
        "password": test_user_password,
    }
    try:
        r = client.post(f"/api/v1/token", data=login_data) # Ensure this path is correct
        r.raise_for_status() # Raise HTTPError for bad responses (4xx or 5xx)
        response = r.json()
        if "access_token" not in response:
             logger.error(f"Key 'access_token' not found in token response: {response}")
             return {}
        auth_token = response["access_token"]
        headers = {"Authorization": f"Bearer {auth_token}"}
        logger.debug(f"Successfully obtained token for user: {test_user.username}")
        return headers
    except Exception as e:
        logger.error(f"Error getting token for user {test_user.username}: {e}. Response status: {r.status_code if 'r' in locals() else 'N/A'}, Response text: {r.text if 'r' in locals() else 'N/A'}")
        # Return empty headers as fallback
        return {}

@pytest.fixture(scope="function")
def test_admin_token_headers(client: TestClient, test_admin_user: models.User, test_user_password) -> Dict[str, str]:
    """Get authentication token headers for the admin test user."""
    logger.debug(f"Attempting to get token for admin user: {test_admin_user.username}")
    login_data = {
        "username": test_admin_user.username,
        "password": test_user_password,
    }
    try:
        r = client.post(f"/api/v1/token", data=login_data) # Ensure this path is correct
        r.raise_for_status()
        response = r.json()
        if "access_token" not in response:
             logger.error(f"Key 'access_token' not found in admin token response: {response}")
             return {}
        auth_token = response["access_token"]
        headers = {"Authorization": f"Bearer {auth_token}"}
        logger.debug(f"Successfully obtained token for admin user: {test_admin_user.username}")
        return headers
    except Exception as e:
        logger.error(f"Error getting token for admin user {test_admin_user.username}: {e}. Response status: {r.status_code if 'r' in locals() else 'N/A'}, Response text: {r.text if 'r' in locals() else 'N/A'}")
        # Return empty headers as fallback
        return {}

# Add other fixtures if needed (e.g., database session fixture)
# @pytest.fixture(scope="function")
# def db_session() -> Generator[Session, None, None]:
#     db = SessionLocal()
#     try:
#         yield db
#     finally:
#         db.close() 
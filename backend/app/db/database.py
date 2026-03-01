from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import logging

from app.core.config import get_settings

settings = get_settings()
logger = logging.getLogger(__name__)

# Create SQLAlchemy engine with database-specific configurations
if settings.DB_TYPE.lower() == "sqlite":
    # SQLite-specific configuration
    engine = create_engine(
        settings.get_database_url,
        connect_args={"check_same_thread": False},  # Needed for SQLite
        pool_pre_ping=True,  # Check the connection before using it
    )
    logger.info(f"Configured SQLite database engine at {settings.SQLITE_DB}")
else:
    # PostgreSQL configuration
    engine = create_engine(
        settings.get_database_url,
        pool_size=5,
        max_overflow=10,
        pool_timeout=30,
        pool_pre_ping=True,
        pool_recycle=1800,  # Recycle connections after 30 minutes
    )
    logger.info(f"Configured PostgreSQL database engine at {settings.POSTGRES_SERVER}:{settings.POSTGRES_PORT}/{settings.POSTGRES_DB}")

# Create session factory
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Create base class for models
Base = declarative_base()

# Dependency to get DB session
def get_db():
    """
    Get a database session.
    
    Yields:
        Session: A SQLAlchemy session
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close() 
from fastapi import FastAPI, Request, Depends, HTTPException, status, Form, UploadFile, File, BackgroundTasks
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os
import logging
import time
from sqlalchemy.orm import Session
from pathlib import Path
import sys
from fastapi.routing import APIRoute

from app.core.config import get_settings, setup_directories

from app.routers import images, processing, measurements, auth, users, tasks, msop, measurement_tasks, sharing, templates, export, label_classes
from app.routers import notifications
from app.routers import notifications_ws
from app.db.database import engine, Base, get_db, SessionLocal
from app.crud import crud_user
from app.schemas.user import UserCreate
from app.core.enums import UserRole
# Import needed for service registry but we won't schedule it
from app.services.scale_detection_service import ScaleDetectionService

# Initialize settings first (needed for logging level)
settings = get_settings()

# Configure logging - DEBUG level only when DEBUG=True
logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    stream=sys.stdout
)
logger = logging.getLogger("main")

# Log startup mode
if settings.DEBUG:
    logger.info("DEBUG mode enabled - verbose logging active")
else:
    logger.info("Production mode - INFO level logging")

# Create required directories
setup_directories()

# Initialize FastAPI
app = FastAPI(
    title=settings.APP_NAME,
    description=settings.APP_DESCRIPTION,
    version=settings.APP_VERSION,
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=[
        "Accept",
        "Accept-Language",
        "Content-Language",
        "Content-Type",
        "Authorization",
        "X-Requested-With",
        "Origin"
    ],
)

# --- Add logging to check CORS origins --- 
logger.info(f"CORSMiddleware configured with allow_origins: {settings.CORS_ORIGINS}")
# --- End logging --- 

# Include routers
app.include_router(images.router, prefix="/api", tags=["Images"])
app.include_router(processing.router, prefix="/api", tags=["Processing"])
app.include_router(measurements.router, prefix="/api/measurements", tags=["Measurements"])
app.include_router(auth.router, prefix="/api/v1")
app.include_router(users.router, prefix="/api/v1/users", tags=["Users"])
app.include_router(tasks.router) # Router for Celery background tasks (prefix defined in router)
app.include_router(msop.router, prefix="/api/v1/msops", tags=["mSOPs"])
app.include_router(measurement_tasks.router) # Router for measurement tasks (prefix defined in router)
app.include_router(sharing.router) # Router for simple folder sharing (prefix defined in router)
app.include_router(templates.router, prefix="/api/templates", tags=["Templates"])
app.include_router(export.router, prefix="/api/export", tags=["Export"])
app.include_router(notifications.router, prefix="/api/v1/notifications", tags=["Notifications"])
app.include_router(notifications_ws.router, tags=["Notifications-WS"])
app.include_router(label_classes.router, prefix="/api/v1/label-classes", tags=["Label Classes"])

# --- List all registered routes for debugging ---
def list_routes(app):
    logger.debug("Registered routes:")
    for route in app.routes:
        if isinstance(route, APIRoute):
            methods = ",".join(route.methods)
            logger.debug(f"  {route.path} [{methods}]")

list_routes(app)
# --- End route listing ---

# Mount static files for uploaded images
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

# Create database tables and default admin
@app.on_event("startup")
async def initialize_database():
    # Get settings within the startup event context
    settings = get_settings()
    
    # Skip database initialization/creation during tests
    if settings.ENV == "test":
        logger.info("Skipping database table creation in test environment.")
        return
        
    try:
        start_time = time.time()
        # Create tables if they don't exist (only in non-test environments)
        logger.info(f"Attempting to create database tables using engine: {engine.url}")
        Base.metadata.create_all(bind=engine)
        
        if settings.DB_TYPE.lower() == "sqlite":
            logger.info(f"Using SQLite database at {settings.SQLITE_DB}")
            logger.info(f"Tables created in SQLite database in {time.time() - start_time:.2f} seconds")
        else:
            logger.info(f"Using PostgreSQL database at {settings.POSTGRES_SERVER}:{settings.POSTGRES_PORT}/{settings.POSTGRES_DB}")
            if settings.POSTGRES_SCHEMA:
                logger.info(f"Using PostgreSQL schema: {settings.POSTGRES_SCHEMA}")
            logger.info(f"Tables created/verified in PostgreSQL database in {time.time() - start_time:.2f} seconds")

        # Create default admin user if it doesn't exist
        db: Session = SessionLocal() # Create a new session
        try:
            admin_user = crud_user.get_user_by_username(db, username="admin")
            if not admin_user:
                logger.info("Default admin user not found, creating one.")
                admin_user_in = UserCreate(
                    username="admin",
                    password=settings.FIRST_ADMIN_PASSWORD,
                    role=UserRole.ADMIN # Set role to ADMIN
                )
                crud_user.create_user(db=db, user=admin_user_in)
                logger.info("Default admin user 'admin' created successfully.")
            else:
                logger.info("Default admin user 'admin' already exists.")
        finally:
            db.close() # Ensure the session is closed

    except Exception as e:
        logger.error(f"Error initializing database or creating admin user: {str(e)}")
        logger.warning("Application will run with limited functionality due to database connection issues")
        
        if settings.DB_TYPE.lower() != "sqlite":
            logger.warning("If PostgreSQL is not running, consider switching to SQLite")
            logger.info("To use SQLite instead, set DB_TYPE=sqlite in your .env file")
            logger.info("Or run: python switch_db.py sqlite")

@app.get("/")
async def root():
    return {"message": "Welcome to Mobi API"}

@app.get("/health")
async def health_check(db: Session = Depends(get_db)):
    """
    Health check endpoint that verifies database connection.
    """
    try:
        # Simple database query to check connection
        db.execute("SELECT 1")
        return {
            "status": "ok",
            "database": "connected",
            "version": settings.APP_VERSION,
            "db_type": settings.DB_TYPE
        }
    except Exception as e:
        return {
            "status": "error",
            "database": "disconnected",
            "error": str(e),
            "db_type": settings.DB_TYPE
        } 
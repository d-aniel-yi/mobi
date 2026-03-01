from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import images, processing
from app.core.config import Settings, setup_directories

# Set up directories when the app is imported
setup_directories()

def create_app(settings: Settings = None) -> FastAPI:
    if settings is None:
        from app.core.config import get_settings
        settings = get_settings()
    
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
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    # Include routers
    app.include_router(images.router, prefix="/api", tags=["images"])
    app.include_router(processing.router, prefix="/api/processing", tags=["processing"])
    
    @app.get("/")
    async def root():
        return {
            "app_name": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "description": settings.APP_DESCRIPTION
        }
    
    @app.get("/health")
    async def health_check():
        return {"status": "healthy"}
    
    return app 
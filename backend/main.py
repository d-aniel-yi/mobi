import uvicorn
from app import create_app
from app.core.config import get_settings, setup_directories

# Set up required directories
setup_directories()

# Create the FastAPI application
settings = get_settings()
app = create_app(settings)

if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.DEBUG
    ) 
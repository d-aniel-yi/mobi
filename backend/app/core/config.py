import os
from typing import List, Optional, Union, Literal
from pydantic_settings import BaseSettings
from pydantic import field_validator
from functools import lru_cache
from dotenv import load_dotenv
import logging
import json

# Load environment variables from .env file
load_dotenv()

# Get the base directory of the application
BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

class Settings(BaseSettings):
    # Application settings
    APP_NAME: str = "Mobi API"
    APP_DESCRIPTION: str = "Backend API for Mobi - Advanced Image Processing and Metrology"
    APP_VERSION: str = "1.0.0"

    # Security settings
    SECRET_KEY: str = "dev-secret-CHANGE-IN-PRODUCTION"
    FIRST_ADMIN_PASSWORD: str = "metrology123"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # CORS settings
    CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://localhost:5173"]
    
    # File upload settings
    UPLOAD_DIR: str = os.path.join(BASE_DIR, "uploads")
    MAX_UPLOAD_SIZE: int = 10 * 1024 * 1024  # 10MB
    
    # Database settings
    DB_TYPE: Union[Literal["sqlite"], Literal["postgresql"]] = "sqlite"
    
    # SQLite settings
    SQLITE_DB: str = os.path.join(BASE_DIR, "metrostudio.db")
    
    # PostgreSQL settings
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_PORT: str = "5432"
    POSTGRES_DB: str = "metrostudio"
    POSTGRES_SCHEMA: Optional[str] = None
    
    # Override database URL (optional)
    DATABASE_URL: Optional[str] = None
    
    # Environment settings
    ENV: str = "development"
    DEBUG: bool = True
    
    # Cache Directories
    EDGE_CACHE_DIR: str = os.path.join("cache", "edge_maps")

    # --- SAM Model Configuration ---
    SAM_MODEL_TYPE: Literal["vit_h", "vit_l", "vit_b", "vit_t"] = "vit_l" # Default model type (set to vit_l)
    SAM_CHECKPOINT_PATH: str = "models/sam_vit_l_0b3195.pth" # Default path (set to vit_l checkpoint)

    # --- SAM Automatic Mask Generator Parameters ---
    SAM_POINTS_PER_SIDE: int = 32
    SAM_PRED_IOU_THRESH: float = 0.88
    SAM_STABILITY_SCORE_THRESH: float = 0.95
    SAM_MIN_MASK_REGION_AREA: int = 0

    # --- SAM Preprocessing Parameters ---
    SAM_RESIZE_MAX_DIM: int = 1024 # Max dimension (W or H) to resize image to before SAM (0 = off)
    SAM_DENOISE_KERNEL_SIZE: int = 5 # Gaussian blur kernel size before SAM (odd number, 0 = off)

    # --- Path Optimization Parameters ---
    PATH_OPTIMIZATION_PIXELS_PER_SUBDIVISION: float = 1 # Target pixel spacing for subdivision
    DEBUG_PATH_OPTIMIZATION: bool = True # Enable debug mode for path optimization

    # --- Celery Configuration ---
    CELERY_BROKER_URL: str = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
    CELERY_RESULT_BACKEND: str = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/0")

    # --- Redis Configuration (for direct use, e.g., SAM embedding cache) ---
    REDIS_URL: Optional[str] = os.getenv("REDIS_URL", None) # Defaults to CELERY_BROKER_URL if not set

    # --- SAM Service specific Timeouts ---
    SAM_EMBEDDING_GENERATION_TIMEOUT_SECONDS: int = 120 # Timeout for on-the-fly embedding generation
    SAM_EMBEDDING_CACHE_EXPIRATION_SECONDS: int = 60 #3600 * 24 # Expiration for cached embeddings in Redis (24 hours)

    @field_validator('SECRET_KEY')
    @classmethod
    def warn_insecure_secret(cls, v: str) -> str:
        if v == "dev-secret-CHANGE-IN-PRODUCTION" or len(v) < 32:
            logging.warning(
                "SECURITY WARNING: Using default or weak SECRET_KEY! "
                "Generate a secure key with: python -c 'import secrets; print(secrets.token_urlsafe(32))'"
            )
        return v

    @field_validator('FIRST_ADMIN_PASSWORD')
    @classmethod
    def warn_default_admin_password(cls, v: str) -> str:
        if v == "metrology123":
            logging.warning(
                "SECURITY WARNING: Using default admin password! "
                "Set FIRST_ADMIN_PASSWORD environment variable to a secure password."
            )
        return v

    @field_validator('CORS_ORIGINS', mode='before')
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            if v.startswith('['):
                return json.loads(v)
            return [origin.strip() for origin in v.split(',') if origin.strip()]
        return v

    @property
    def get_database_url(self) -> str:
        """
        Constructs and returns the database connection URL.
        
        Returns:
            str: Database connection URL
        """
        if self.DATABASE_URL:
            return self.DATABASE_URL
            
        if self.DB_TYPE.lower() == "sqlite":
            return f"sqlite:///{self.SQLITE_DB}"
            
        # PostgreSQL URL
        postgres_url = f"postgresql://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}@{self.POSTGRES_SERVER}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        
        # Add schema if specified
        if self.POSTGRES_SCHEMA:
            postgres_url += f"?options=-csearch_path={self.POSTGRES_SCHEMA}"
            
        return postgres_url
        
    def get_redis_url(self) -> str:
        """
        Returns the Redis URL, defaulting to CELERY_BROKER_URL if REDIS_URL is not explicitly set.
        """
        return self.REDIS_URL or self.CELERY_BROKER_URL

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        case_sensitive = True
        extra = "ignore"  # Ignore extra fields/env vars that aren't defined in the model

@lru_cache
def get_settings() -> Settings:
    """
    Returns cached settings instance.
    
    Returns:
        Settings: Application settings
    """
    return Settings()

# Create upload directory if it doesn't exist
def setup_directories():
    settings = get_settings()
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True) 
    os.makedirs(settings.EDGE_CACHE_DIR, exist_ok=True) # Ensure edge cache dir exists 
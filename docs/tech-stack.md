# Tech Stack

## Overview

Mobi is built with a Python/FastAPI backend, React/TypeScript frontend, PostgreSQL database, Redis cache, and Celery workers for background task processing. The system specializes in advanced image processing using computer vision and machine learning techniques.

## Backend

| Component | Version | Purpose |
|-----------|---------|---------|
| Python | 3.11 | Programming language |
| FastAPI | 0.104.1 | Web framework and REST API |
| Uvicorn | 0.24.0 | ASGI server |
| SQLAlchemy | 2.0.40 | Database ORM |
| Alembic | 1.13.1 | Database migrations |
| Pydantic | 2.5.2 | Data validation and settings |
| Pydantic Settings | 2.1.0 | Environment configuration management |
| Celery | 5.4.0 | Background task queue |
| Redis (client) | 5.0.7 | Task broker and cache client |
| python-dotenv | 1.0.0 | Environment variable loader |

## Frontend

| Component | Version | Purpose |
|-----------|---------|---------|
| React | 18.2.0 | UI library |
| TypeScript | 4.9.5 | Type system |
| Redux Toolkit | 1.9.7 | State management |
| Material-UI (MUI) | 5.14.18 | Component library |
| Emotion | 11.11.0 | CSS-in-JS styling |
| Axios | 1.6.2 | HTTP client |
| React Router DOM | 6.20.1 | Client-side routing |
| Craco | 7.1.0 | Build configuration |
| React Scripts | 5.0.1 | Create React App tooling |

## Image Processing and ML

| Component | Version | Purpose |
|-----------|---------|---------|
| OpenCV | 4.8.1.78 | Computer vision operations |
| NumPy | 1.26.2 | Numerical computing |
| SciPy | 1.11.4 | Scientific computing |
| Pillow | 10.3.0 | Image handling (PIL) |
| scikit-image | 0.22.0 | Image processing algorithms (Active Contour Models) |
| PyTorch | (latest) | Deep learning framework (required for SAM) |
| segment-anything | (latest) | Meta's SAM model for image segmentation |
| PyTesseract | 0.3.10 | OCR (Optical Character Recognition) |
| tifffile | 2023.9.26 | TIFF metadata extraction |

## Infrastructure

| Component | Version | Purpose |
|-----------|---------|---------|
| PostgreSQL | 15-alpine | Primary database |
| SQLite | (built-in) | Development database fallback |
| Redis | 7-alpine | Task broker and cache |
| Nginx | (latest) | Frontend static file server (in frontend Docker image) |
| Docker Compose | (latest) | Container orchestration |

## Authentication

| Component | Version | Purpose |
|-----------|---------|---------|
| python-jose | 3.3.0 | JWT token handling |
| passlib | 1.7.4 | Password hashing framework |
| bcrypt | 3.1.7 | Password hashing algorithm (bcrypt) |

## Testing

| Component | Version | Purpose |
|-----------|---------|---------|
| Pytest | 7.4.3 | Python test framework |
| pytest-asyncio | (latest) | Async test support |
| pytest-cov | (latest) | Code coverage reporting |
| pytest-mock | (latest) | Mock and patching utilities |
| Faker | 25.2.0 | Fake data generation for tests |
| httpx | 0.25.2 | Async HTTP client for API tests |
| Jest | 29.7.0 | JavaScript test runner |
| Testing Library | 16.3.0 | React component testing |

## Cross-References

- [Architecture Overview](architecture/overview.md) - System architecture and design
- [Environment Variables](environment-variables.md) - Configuration reference

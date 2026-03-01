# Mobi Backend Structure

## Overview

The Mobi backend is a FastAPI application organized in layers. Each layer has a clear responsibility and depends only on layers below it, ensuring separation of concerns and maintainability.

## Layer Diagram

```mermaid
flowchart TD
    api[API Layer<br/>Routers<br/>app/routers/]
    service[Service Layer<br/>Business Logic<br/>app/services/]
    crud[CRUD Layer<br/>Database Operations<br/>app/crud/]
    db[(Database Layer<br/>Models + SQLAlchemy<br/>app/db/)]
    core[Core Layer<br/>Config, Security, Enums<br/>app/core/]
    tasks[Task Queue<br/>Celery Workers<br/>app/services/task_queue/]

    api -->|calls| service
    service -->|calls| crud
    service -->|enqueues| tasks
    crud -->|queries| db
    tasks -->|queries| db

    core -.->|used by| api
    core -.->|used by| service
    core -.->|used by| crud
    core -.->|used by| tasks
```

## Layer Reference

| Layer | Location | Responsibility | Key Files |
|-------|----------|----------------|-----------|
| API | `app/routers/` | HTTP endpoints and request/response handling | auth.py, images.py, measurements.py, processing.py, templates.py, tasks.py, export.py |
| Services | `app/services/` | Business logic and orchestration | image_service.py, sam_service.py, measurement_processing_service.py, preview_service.py, plot_service.py, edge_detection.py |
| CRUD | `app/crud/` | Database operations (create, read, update, delete) | crud_image.py, crud_measurement.py, crud_user.py, crud_template.py, crud_task.py |
| Database | `app/db/` | Schema definition and database connection | database.py (engine, session), models.py (ORM models) |
| Core | `app/core/` | Cross-cutting concerns | config.py (settings), security.py (JWT), enums.py (constants) |
| Task Queue | `app/services/task_queue/` | Async background processing | worker.py (Celery app), tasks.py (CPU tasks), gpu_sam_tasks.py (GPU tasks) |

## API Route Groups

| Route Prefix | Router File | Purpose |
|--------------|-------------|---------|
| `/api` | images.py | Image upload, retrieval, update, delete, and file operations |
| `/api/v1` | auth.py | Authentication endpoints (login, token refresh) |
| `/api/measurements` | measurements.py | Measurement CRUD operations |
| `/api/processing` | processing.py | Image processing (preview, segmentation, effects, edge detection) |
| `/api/templates` | templates.py | Template management for automated detection |
| `/api/tasks` | tasks.py | Celery task status, results, and management |
| `/api/exports` | export.py | Data export in various formats (CSV, JSON, COCO, YOLO) |

## Authentication

JWT bearer tokens implemented via `security.py`. Protected routes use `Depends(get_current_active_user)` dependency injection. Admin-only routes add role checking. Three user roles supported:

- **ADMIN**: Full access including user management and system configuration
- **USER**: Standard access for creating and managing own measurements
- **VIEWER**: Read-only access to shared measurements

Token configuration (expiration, secret key) managed via environment variables in `config.py`.

## Database

Supports both PostgreSQL (production) and SQLite (development/testing). Database type configured via `DB_TYPE` environment variable. Connection strings defined in `.env` file:

- **PostgreSQL**: `DATABASE_URL=postgresql://user:password@mobi_db:5432/metrostudio`
- **SQLite**: `DATABASE_URL=sqlite:///./metrostudio.db`

Schema migrations managed by Alembic in `backend/alembic/` directory. All models defined in `app/db/models.py` using SQLAlchemy ORM. See [Environment Variables](../environment-variables.md) for database configuration options.

## Task Queue

Celery workers handle long-running operations to avoid blocking HTTP requests:

- **CPU Worker** (`mobi_cpu_worker`): Template matching, scale detection, batch processing
- **GPU Worker** (`mobi_gpu_worker`): SAM segmentation, AI-powered feature detection

Tasks defined in `app/services/task_queue/tasks.py` and `gpu_sam_tasks.py`. Workers consume from Redis queues (`celery` and `gpu_sam_queue`). Task status queryable via `/api/tasks` endpoints.

## See Also

- [Architecture Overview](overview.md) — High-level component diagram and service descriptions
- [Data Flow](data-flow.md) — How data moves through backend layers
- [Tech Stack](../tech-stack.md) — Python version, FastAPI version, and dependency versions

# Data Flow

Mobi processes three primary data flows: image upload and storage, measurement creation and calculation, and background task processing (template matching, SAM segmentation). This document traces each flow from user action through the system.

## Table of Contents

- [Image Upload Flow](#image-upload-flow)
- [Measurement Flow](#measurement-flow)
- [Background Task Flow: Template Matching](#background-task-flow-template-matching)
- [Background Task Flow: SAM Segmentation](#background-task-flow-sam-segmentation)
- [Image Processing Pipeline](#image-processing-pipeline)
- [Data Storage Summary](#data-storage-summary)
- [See Also](#see-also)

## Image Upload Flow

```mermaid
flowchart TD
    User[User selects files] -->|Drag & drop or file picker| Frontend[Frontend]
    Frontend -->|POST /api/images/upload| Backend[Backend API]
    Backend --> Validate{Validate file type/size}
    Validate -->|Invalid| Error[Return 400 error]
    Validate -->|Valid| Save[Save to uploads/ volume]
    Save --> Record[Create Image record in PostgreSQL]
    Record --> Thumb[Generate thumbnail]
    Thumb --> Queue{Metadata extraction?}
    Queue -->|Yes| Redis[(Redis queue)]
    Redis --> Worker[Celery CPU worker]
    Worker --> Extract[Extract TIFF/EXIF metadata]
    Extract --> DB[(Save metadata to PostgreSQL)]
    Queue -->|No| Response[Return image IDs]
    Response --> Redux[Frontend updates Redux state]
```

### Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/images/upload` | POST | Upload one or more images (multipart form) |
| `/api/images` | GET | List images with pagination |
| `/api/images/{id}` | GET | Retrieve image metadata |
| `/api/images/{id}/metadata` | GET | Get extracted TIFF/EXIF metadata |
| `/api/images/delete` | POST | Delete images by ID |
| `/api/images/scale` | POST | Set scale factor for images |

**Storage:** Uploaded files are stored in the `uploads/` Docker volume. Thumbnails are generated and stored alongside the original files.

## Measurement Flow

```mermaid
flowchart TD
    User[User draws on canvas] -->|Path, polygon, rectangle, angle| Frontend[Frontend]
    Frontend -->|POST /api/measurements| Backend[Backend API]
    Backend --> CRUD[Persist to PostgreSQL via CRUD layer]
    CRUD --> Calc[Calculate real-world values using image scale]
    Calc --> Return[Return measurement with computed results]
    Return --> Redux[Frontend updates Redux state]
    Redux --> Canvas[Re-render canvas overlay]
```

### Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/measurements` | POST | Create measurement |
| `/api/measurements/{id}` | GET | Get measurement |
| `/api/measurements/{id}` | PUT | Update measurement |
| `/api/measurements/{id}` | DELETE | Delete measurement |
| `/api/measurements/batch` | POST | Create multiple measurements |
| `/api/measurements/batch` | DELETE | Delete multiple measurements |
| `/api/measurements/image/{image_id}` | GET | Get all measurements for an image |
| `/api/measurements/folder` | POST | Get aggregated measurements for a folder |

Measurements are synchronous — no background processing. Real-world values are calculated at creation time using the image's scale factor.

## Background Task Flow: Template Matching

```mermaid
flowchart TD
    User[User selects template + image range] --> Frontend[Frontend]
    Frontend -->|POST /api/processing/batch/folder_template_match| Backend[Backend API]
    Backend --> Create[Create Celery task, return task ID]
    Create --> Redis[(Redis queue: celery)]
    Redis --> Worker[CPU worker picks up task]
    Worker --> Process[Process images sequentially]
    Process --> Match{Match found?}
    Match -->|Yes| Write[Create measurement in PostgreSQL]
    Match -->|No| Next[Next image]
    Write --> Next
    Next --> Done{More images?}
    Done -->|Yes| Process
    Done -->|No| Complete[Task SUCCESS]
    Frontend -->|Poll GET /api/tasks/{id}| Status[Check task status]
    Complete --> Refresh[Frontend refreshes image data]
```

### Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/processing/batch/folder_template_match` | POST | Start template matching job across folder |
| `/api/tasks/{id}` | GET | Check task status and progress |
| `/api/tasks/{id}/cancel` | POST | Cancel a running task |
| `/api/tasks/recognize_features/template_match` | POST | Start single-image template match |

**Task states:** `PENDING` &rarr; `STARTED` &rarr; `SUCCESS` / `FAILURE`

Frontend polls `/api/tasks/{id}` for status updates. On completion, frontend refreshes image data to show new measurements.

## Background Task Flow: SAM Segmentation

```mermaid
flowchart TD
    User[User clicks point or draws box on image] --> Frontend[Frontend]
    Frontend -->|POST /api/processing/sam/polygon| Backend[Backend API]
    Backend --> Check{Embedding cached in Redis?}
    Check -->|Yes| Predict[Run mask prediction]
    Check -->|No| Queue[Queue embedding generation]
    Queue --> Redis[(Redis: gpu_sam_queue)]
    Redis --> GPU[GPU worker with CUDA]
    GPU --> Embed[Generate SAM embedding]
    Embed --> Cache[Cache embedding in Redis with TTL]
    Cache --> Predict
    Predict --> Mask[Generate polygon mask]
    Mask --> Return[Return measurement with polygon]
    Return --> Canvas[Frontend renders polygon on canvas]
```

### Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/processing/sam/polygon` | POST | Generate SAM segmentation polygon from point/box prompt |

**GPU requirement:** SAM tasks require the `mobi_gpu_worker` service with NVIDIA GPU. If no GPU worker is running, embedding generation tasks remain queued indefinitely.

**Caching:** SAM embeddings are cached in Redis with a configurable TTL (`SAM_EMBEDDING_CACHE_EXPIRATION_SECONDS`). Subsequent segmentation requests on the same image reuse the cached embedding.

## Image Processing Pipeline

```mermaid
flowchart LR
    User[User applies filter] --> Type{Processing type}
    Type -->|Preview| Preview[GET /api/processing/preview/{type}/{image_id}]
    Type -->|Batch apply| Task[POST /api/tasks — Celery task]
    Preview --> Base64[Return base64 preview, no save]
    Task --> Redis[(Redis queue)]
    Redis --> Worker[CPU worker processes]
    Worker --> Save[Save result to DB]
```

### Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/processing/preview/{type}/{image_id}` | POST | Generate preview (threshold, edge detection, brightness). Returns base64, no persistence. |
| `/api/tasks` | POST | Start background processing task (heavy operations). |

**Preview path:** Lightweight, synchronous. Returns base64-encoded image for immediate display.

**Apply path:** Background task via Celery for heavy processing. Results saved to database.

## Data Storage Summary

| Data | Storage | Location |
|------|---------|----------|
| Image files | File system | `uploads/` Docker volume |
| Image metadata | PostgreSQL | `image`, `image_metadata` tables |
| Measurements | PostgreSQL | `measurement` table |
| User accounts | PostgreSQL | `user` table |
| Templates | PostgreSQL | `template` table |
| Task status | PostgreSQL + Redis | DB for persistent record, Redis for Celery state |
| SAM embeddings | Redis | Cached with configurable TTL |
| Edge maps | File system | `cache/edge_maps/` directory |

## See Also

- [Architecture Overview](overview.md) — System components and Docker services
- [Backend Structure](backend-structure.md) — Internal backend layers and API route groups
- [Environment Variables](../environment-variables.md) — Redis, database, and SAM configuration

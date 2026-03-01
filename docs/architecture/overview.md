# Mobi Architecture Overview

## Table of Contents

- [Overview](#overview)
- [High-Level Component Diagram](#high-level-component-diagram)
- [Services](#services)
- [Volumes](#volumes)
- [Networks](#networks)
- [GPU Support](#gpu-support)
- [SAM (Segment Anything Model)](#sam-segment-anything-model)
- [See Also](#see-also)

## Overview

Mobi is a self-hosted web application for image measurement and analysis. It runs as a set of Docker containers orchestrated by Docker Compose, consisting of a FastAPI backend, React frontend, Celery workers for async processing, PostgreSQL database, and Redis for task queue management and caching.

## High-Level Component Diagram

```mermaid
flowchart LR
    frontend[mobi_frontend<br/>Nginx :80<br/>Host :3000]
    backend[mobi_backend<br/>FastAPI :8000]
    db[(mobi_db<br/>PostgreSQL :5432)]
    redis[(mobi_redis<br/>Redis :6379)]
    cpu_worker[mobi_cpu_worker<br/>Celery<br/>Queue: celery]
    gpu_worker[mobi_gpu_worker<br/>Celery + CUDA<br/>Queue: gpu_sam_queue]

    frontend -->|HTTP| backend
    backend -->|SQL| db
    backend -->|Redis Protocol| redis
    cpu_worker -->|Redis Protocol| redis
    cpu_worker -->|SQL| db
    gpu_worker -->|Redis Protocol| redis
    gpu_worker -->|SQL| db
    backend -.->|Enqueue Tasks| redis
    redis -.->|Dispatch Tasks| cpu_worker
    redis -.->|Dispatch Tasks| gpu_worker
```

## Services

| Service | Container Name | Image | Port | Purpose |
|---------|----------------|-------|------|---------|
| backend | mobi_backend | mobi-backend:latest | 8000 | FastAPI REST API server with Uvicorn |
| frontend | mobi_frontend | mobi-frontend:latest | 80 (host: 3000) | React web UI served by Nginx |
| db | mobi_db | postgres:15-alpine | 5432 | PostgreSQL database for persistent data |
| redis | mobi_redis | redis:7-alpine | 6379 | Task broker and cache |
| cpu_worker | mobi_cpu_worker | mobi-backend:latest | N/A | Celery worker for CPU-bound tasks (template matching, scale detection) |
| gpu_worker | mobi_gpu_worker | mobi-backend-gpu:latest | N/A | Celery worker for GPU-accelerated SAM segmentation |

## Volumes

| Volume | Mount Point | Purpose |
|--------|-------------|---------|
| postgres_data | /var/lib/postgresql/data/ | PostgreSQL database files |
| uploads | /app/uploads | User-uploaded images and generated files |
| mobi_data | /var/lib/mobi | Application data (last-seen timestamp, session state) |

## Networks

All services communicate on the `mobi_network` Docker bridge network. Services reference each other by container name (e.g., backend connects to `mobi_db:5432`).

## GPU Support

The `mobi_gpu_worker` service requires an NVIDIA GPU and the nvidia-container-runtime installed on the host system. It uses Docker Compose deploy.resources.reservations to request GPU access. This service is optional — Mobi works without it, but SAM-based segmentation features will not be available. If no GPU is present, the gpu_worker service will fail to start but other services remain functional.

## SAM (Segment Anything Model)

Mobi uses Meta AI's Segment Anything Model (SAM) for interactive image segmentation — identifying and masking objects based on point clicks or bounding boxes. SAM enables users to quickly isolate regions of interest without manual polygon drawing. See [SAM on GitHub](https://github.com/facebookresearch/segment-anything) for more information.

SAM requires GPU acceleration and supports multiple model variants with different accuracy/performance tradeoffs:
- **vit_h** (huge): Highest accuracy, slowest inference (~2.5GB VRAM)
- **vit_l** (large): Balanced accuracy and speed (~1.2GB VRAM)
- **vit_b** (base): Faster inference with reduced accuracy (~375MB VRAM)
- **vit_t** (tiny): Lightweight mobile-friendly variant

The `mobi_gpu_worker` service loads SAM models from the `backend/models/` directory and processes tasks from the `gpu_sam_queue` queue.

## See Also

- [Backend Structure](backend-structure.md) — Internal backend architecture and layer organization
- [Data Flow](data-flow.md) — How data moves through the system from upload to export
- [Tech Stack](../tech-stack.md) — Languages, frameworks, libraries, and versions
- [Environment Variables](../environment-variables.md) — Configuration reference and defaults

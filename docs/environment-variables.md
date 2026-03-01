# Environment Variables

This reference documents all environment variables for Mobi. For quick setup, copy `backend/.env.example` to `backend/.env`. This document provides additional context for each variable.

> **Source of truth:** [`backend/.env.example`](../backend/.env.example) contains working defaults for local development. This document adds context, Docker Compose values, and production guidance.

## Table of Contents

- [Security Settings](#security-settings)
- [Application Settings](#application-settings)
- [CORS Settings](#cors-settings)
- [Database Settings](#database-settings)
- [File Upload Settings](#file-upload-settings)
- [Cache Settings](#cache-settings)
- [SAM Model Settings](#sam-model-settings)
- [SAM Generator Settings](#sam-generator-settings)
- [SAM Preprocessing Settings](#sam-preprocessing-settings)
- [Path Optimization Settings](#path-optimization-settings)
- [Redis / Celery Settings](#redis--celery-settings)
- [SAM Service Timeouts](#sam-service-timeouts)
- [Production Deployment Checklist](#production-deployment-checklist)

## Security Settings

**CHANGE IN PRODUCTION** — All security variables must be updated before production deployment.

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `SECRET_KEY` | string | `dev-secret-CHANGE-IN-PRODUCTION` | (use default) | **Generate unique key** | JWT token signing key. Must be unique per deployment. |
| `FIRST_ADMIN_PASSWORD` | string | `metrology123` | (use default) | **Set strong password** | Password for the admin account created on first startup. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | int | `1440` | `1440` | `1440` | JWT token validity period in minutes. Default: 24 hours. |

Generate a production secret key:

```bash
python -c 'import secrets; print(secrets.token_urlsafe(32))'
```

## Application Settings

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `APP_NAME` | string | `Mobi API` | `Mobi API` | `Mobi API` | Application name shown in API docs. |
| `APP_DESCRIPTION` | string | `Backend API for Mobi...` | (use default) | (use default) | Description shown in API docs. |
| `APP_VERSION` | string | `1.0.0` | (use default) | (use default) | Version string shown in API docs. |
| `ENV` | string | `development` | `development` | `production` | Environment mode. Values: `development`, `production`, `test`. |
| `DEBUG` | bool | `true` | `true` | `false` | Log level. `true` = DEBUG, `false` = INFO. |

## CORS Settings

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `CORS_ORIGINS` | string | `http://localhost:3000,http://localhost:5173` | (use default) | Your domain(s) | Allowed origins for cross-origin requests. |

Accepts two formats:
- Comma-separated: `http://localhost:3000,http://localhost:5173`
- JSON array: `["http://localhost:3000","http://localhost:5173"]`

Production example: `https://mobi.yourdomain.com`

## Database Settings

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `DB_TYPE` | string | `sqlite` | `sqlite` | `postgresql` | Database engine. `sqlite` for dev, `postgresql` for production. |
| `SQLITE_DB` | string | `metrostudio.db` | (use default) | N/A | SQLite database filename. Relative to backend directory. |
| `POSTGRES_USER` | string | `postgres` | `postgres` | `postgres` | PostgreSQL username. |
| `POSTGRES_PASSWORD` | string | `postgres` | `postgres` | **Set strong password** | PostgreSQL password. |
| `POSTGRES_SERVER` | string | `localhost` | `localhost` | `mobi_db` | PostgreSQL host. Use Docker service name in Compose. |
| `POSTGRES_PORT` | int | `5432` | `5432` | `5432` | PostgreSQL port. |
| `POSTGRES_DB` | string | `metrostudio` | `metrostudio` | `metrostudio` | PostgreSQL database name. |
| `POSTGRES_SCHEMA` | string | (none) | (none) | (none) | Optional PostgreSQL schema name. |
| `DATABASE_URL` | string | (none) | (none) | (none) | Full connection URL. Overrides individual settings above. |

`DB_TYPE` switches the database engine:
- `sqlite` — No external services needed. Good for local development.
- `postgresql` — Required for production. Used automatically in Docker Compose.

If `DATABASE_URL` is set, it takes priority over individual `POSTGRES_*` settings.

## File Upload Settings

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `MAX_UPLOAD_SIZE` | int | `10485760` | (use default) | (use default) | Maximum upload file size in bytes. Default: 10 MB. |
| `UPLOAD_DIR` | string | `uploads` | `uploads` | `uploads` | Upload directory path. Relative to backend directory. Mapped to Docker volume. |

## Cache Settings

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `EDGE_CACHE_DIR` | string | `cache/edge_maps` | (use default) | (use default) | Directory for cached edge detection results. Relative to backend directory. |

## SAM Model Settings

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `SAM_MODEL_TYPE` | string | `vit_l` | `vit_l` | `vit_l` | SAM model variant. See model types below. |
| `SAM_CHECKPOINT_PATH` | string | `models/sam_vit_l_0b3195.pth` | (use default) | (use default) | Path to SAM model checkpoint file. Must be downloaded separately. |

SAM model types (accuracy vs speed tradeoff):

| Model | Size | VRAM | Use Case |
|-------|------|------|----------|
| `vit_h` | Huge | ~2.5 GB | Highest accuracy, slowest |
| `vit_l` | Large | ~1.2 GB | Balanced (default) |
| `vit_b` | Base | ~375 MB | Faster, reduced accuracy |
| `vit_t` | Tiny | Minimal | MobileSAM — fastest, lowest accuracy |

Checkpoint files must be downloaded from [Meta's SAM repository](https://github.com/facebookresearch/segment-anything#model-checkpoints) and placed in `backend/models/`.

## SAM Generator Settings

Optional. Sensible defaults are defined in `config.py`. Uncomment in `.env` to override.

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `SAM_POINTS_PER_SIDE` | int | `32` | Grid density for automatic mask generation. Higher = more masks, slower. |
| `SAM_PRED_IOU_THRESH` | float | `0.88` | Predicted IoU threshold for mask filtering. |
| `SAM_STABILITY_SCORE_THRESH` | float | `0.95` | Stability score threshold for mask filtering. |
| `SAM_MIN_MASK_REGION_AREA` | int | `0` | Minimum mask region area in pixels. `0` = no minimum. |

## SAM Preprocessing Settings

Optional. Controls image preprocessing before SAM inference.

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `SAM_RESIZE_MAX_DIM` | int | `1024` | Max dimension to resize image before SAM processing. `0` = no resize. |
| `SAM_DENOISE_KERNEL_SIZE` | int | `5` | Gaussian blur kernel size before SAM. Must be odd. `0` = no blur. |

## Path Optimization Settings

Optional. Controls measurement path subdivision and debug output.

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `PATH_OPTIMIZATION_PIXELS_PER_SUBDIVISION` | int | `1` | Target pixel spacing for path subdivision. |
| `DEBUG_PATH_OPTIMIZATION` | bool | `true` | Enable debug visualization output for path optimization. |

## Redis / Celery Settings

| Variable | Type | Default | Local Dev | Docker Compose | Description |
|----------|------|---------|-----------|----------------|-------------|
| `CELERY_BROKER_URL` | string | `redis://localhost:6379/0` | (use default) | `redis://mobi_redis:6379/0` | Redis URL for Celery task broker. |
| `CELERY_RESULT_BACKEND` | string | `redis://localhost:6379/0` | (use default) | `redis://mobi_redis:6379/0` | Redis URL for Celery result storage. |
| `REDIS_URL` | string | (defaults to `CELERY_BROKER_URL`) | (use default) | `redis://mobi_redis:6379/0` | Redis URL for direct use (SAM embedding cache). |

In Docker Compose, use the Redis service name `mobi_redis` instead of `localhost`.

## SAM Service Timeouts

Optional. Controls timeout behavior for SAM operations.

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `SAM_EMBEDDING_GENERATION_TIMEOUT_SECONDS` | int | `120` | Timeout for on-the-fly SAM embedding generation. |
| `SAM_EMBEDDING_CACHE_EXPIRATION_SECONDS` | int | `60` | TTL for cached SAM embeddings in Redis. |

## Production Deployment Checklist

Variables that **must** be changed before production deployment:

| Variable | Action |
|----------|--------|
| `SECRET_KEY` | Generate unique key with `python -c 'import secrets; print(secrets.token_urlsafe(32))'` |
| `FIRST_ADMIN_PASSWORD` | Set a strong password |
| `POSTGRES_PASSWORD` | Set a strong password |
| `DB_TYPE` | Set to `postgresql` |
| `POSTGRES_SERVER` | Set to `mobi_db` (Docker Compose) or actual hostname |
| `CELERY_BROKER_URL` | Set to `redis://mobi_redis:6379/0` |
| `CELERY_RESULT_BACKEND` | Set to `redis://mobi_redis:6379/0` |
| `CORS_ORIGINS` | Set to your actual domain(s) |
| `DEBUG` | Set to `false` |
| `ENV` | Set to `production` |

## Cross-References

- [Architecture Overview](architecture/overview.md) — System components and how they connect
- [`backend/.env.example`](../backend/.env.example) — Copy-paste ready defaults for local development

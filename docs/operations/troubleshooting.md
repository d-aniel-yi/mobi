# Troubleshooting

This guide covers common failures in Mobi deployments. For component architecture, see [Architecture Overview](../architecture/overview.md).

## Quick Reference: Health Check

**Check application health:**

```bash
curl http://localhost:8000/health
# Expected: {"status": "ok", "database": "connected", "version": "1.0.0", "db_type": "postgresql"}
```

**Check container status:**

```bash
docker compose ps
```

All services should show `Up` or `healthy`. If a service is `Exit` or `Restarting`, check its logs.

## Viewing Logs

```bash
docker compose logs backend          # All backend logs
docker compose logs --since 1h backend  # Last hour only
docker compose logs --tail 50 backend   # Last 50 lines
docker compose logs -f backend       # Follow (live)
```

Replace `backend` with any service name from the table below.

**Service names differ between environments:**

| Service | Development (docker-compose.yml) | Production (docker-compose.prod.yml) |
|---------|----------------------------------|---------------------------------------|
| Backend API | `backend` | `backend` |
| Frontend | `frontend` | `frontend` |
| Database | `db` | `db` |
| Redis | `redis` | `redis` |
| CPU Worker | `cpu_worker` | `worker` |
| GPU Worker | `gpu_worker` | (not in prod compose) |

## Symptoms Quick-Lookup

| Symptom | Likely Component | Section |
|---------|------------------|---------|
| Cannot connect to application | Frontend/Backend | [Frontend/Backend Connectivity](#frontendbackend-connectivity) |
| "Network Error" or CORS errors in browser | Frontend config | [Frontend/Backend Connectivity](#frontendbackend-connectivity) |
| 502 Bad Gateway | Nginx/Reverse Proxy | [Nginx/Reverse Proxy](#nginxreverse-proxy) |
| 503 errors / slow responses | PostgreSQL | [PostgreSQL](#postgresql) |
| Login fails / "Invalid credentials" | Backend/Database | [PostgreSQL](#postgresql) |
| Tasks stay "pending" / never complete | Redis/Celery | [Redis and Celery Workers](#redis-and-celery-workers) |
| SAM features unavailable | GPU Worker | [GPU Worker](#gpu-worker) |
| "Unknown runtime specified nvidia" | GPU setup | [GPU Worker](#gpu-worker) |
| Data missing after restart | PostgreSQL volumes | [PostgreSQL](#postgresql) |

## PostgreSQL

**Race condition on first startup**

Backend starts before the database is ready. Symptom: backend exits immediately with a connection error on first `docker compose up`.

Fix:

```bash
docker compose restart backend
```

**Connection pool exhaustion**

Shows as intermittent 503 errors under load. Symptom: health check passes but requests fail.

Fix:

```bash
docker compose restart backend
```

**Data loss after restart**

If data disappeared after a restart, the database volume was likely deleted.

**Never run `docker compose down -v` in production.** The `-v` flag deletes named volumes, including the database. Use `docker compose down` (without `-v`) to stop services safely.

**Wrong credentials**

Backend logs show authentication errors. Check that `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `DATABASE_URL` match between services.

```bash
docker compose logs backend | grep -i "authentication\|password\|connection"
```

## Redis and Celery Workers

**Wrong CELERY_BROKER_URL**

Tasks queue in the backend but never complete. The broker URL must use the service name, not `localhost`.

Correct: `redis://mobi_redis:6379/0`
Incorrect: `redis://localhost:6379/0`

Fix: Update `CELERY_BROKER_URL` in your environment file and restart workers.

**Worker crashed mid-task**

A task stays in `pending` state indefinitely. Restart the worker:

```bash
# Development
docker compose restart cpu_worker

# Production
docker compose restart worker
```

**GPU worker fails to start (no GPU)**

This is expected on CPU-only machines. The GPU worker not running does not affect other functionality. Only SAM-related features (segment detection) will be unavailable.

## GPU Worker

**NVIDIA Container Toolkit missing**

Error: `Unknown runtime specified nvidia` or `could not select device driver`.

Fix: Install the NVIDIA Container Toolkit following [NVIDIA's official docs](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html), then restart Docker daemon.

**SAM checkpoint missing**

Error referencing `SAM_CHECKPOINT_PATH` pointing to a file that does not exist.

Fix: Download the SAM checkpoint file and set `SAM_CHECKPOINT_PATH` to its absolute path on the host.

**GPU VRAM exhausted**

OOM errors in `gpu_worker` logs during image processing.

Fix:

```bash
docker compose restart gpu_worker
```

Process fewer images concurrently to avoid repeat OOM errors.

## Frontend/Backend Connectivity

**REACT_APP_API_URL wrong**

Shows as "Network Error" or CORS errors in the browser console.

`REACT_APP_API_URL` is baked into the frontend at **build time**. Changing this variable requires rebuilding the frontend container — editing `.env` and restarting is not enough.

```bash
docker compose build frontend
docker compose up -d frontend
```

**SECRET_KEY changed**

Existing JWT tokens become invalid after `SECRET_KEY` is rotated. All users will be logged out and must sign in again. This is expected behavior.

**Backend not running**

Verify the API is reachable:

```bash
curl http://localhost:8000/docs
docker compose ps
docker compose logs backend
```

## Nginx/Reverse Proxy

**502 Bad Gateway**

Nginx cannot reach the backend. Check that `proxy_pass` in your Nginx config points to the correct backend container name and port (default: `http://backend:8000`).

Check Nginx logs:

```bash
# Host-level Nginx
sudo tail -f /var/log/nginx/error.log

# Containerized Nginx
docker compose logs nginx
```

For Nginx and Traefik HTTPS setup, see:

- [HTTPS with Nginx](../deployment/https-nginx.md)
- [HTTPS with Traefik](../deployment/https-traefik.md)

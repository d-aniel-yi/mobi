# Mobi Docker Compose Quickstart

This guide walks you through deploying Mobi on a single server using Docker Compose — from clone to verified first login.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Step 1: Clone Repository](#step-1-clone-repository)
- [Step 2: Configure Environment](#step-2-configure-environment)
- [Step 3: Start Services (Option A: GHCR Pull - Recommended)](#step-3-start-services-option-a-ghcr-pull---recommended)
- [Step 4: Start Services (Option B: Build from Source)](#step-4-start-services-option-b-build-from-source)
- [Step 5: Verify Deployment](#step-5-verify-deployment)
- [What's Next](#whats-next)
- [Troubleshooting](#troubleshooting)

## Prerequisites

### System Requirements

- Linux server with Docker and Docker Compose installed
- 2 CPU cores, 4 GB RAM minimum (see [hardware requirements](deployment/hardware-requirements.md) for production sizing)
- 10 GB disk space for application and initial data

### Software Requirements

**Docker and Docker Compose:** Check your versions:

```bash
docker --version    # Recommended: 20.10+
docker compose version  # Recommended: 2.0+
```

If not installed, see [Docker installation docs](https://docs.docker.com/engine/install/).

**Optional - GPU Support:** For SAM segmentation features, you need:

- NVIDIA GPU (GTX 1060 or better)
- NVIDIA Container Toolkit installed

Without a GPU, Mobi works fully except SAM-based segmentation features. The `mobi_gpu_worker` service will fail to start but other services remain functional.

### Port Availability

Check that ports 3000, 5432, 6379, and 8000 are available:

```bash
netstat -tuln | grep ':3000\|:5432\|:6379\|:8000'
```

If ports are in use, you can change host port mappings in Step 3 (see Troubleshooting).

## Step 1: Clone Repository

Clone the Mobi repository to your server:

```bash
git clone https://github.com/subhei999/metrostudio.git
cd metrostudio
```

This downloads the application source code, Docker Compose configurations, and deployment scripts.

## Step 2: Configure Environment

Copy the example environment file to create your configuration:

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env` and update the minimum required variables:

| Variable | Default | What to Change |
|----------|---------|----------------|
| `SECRET_KEY` | `dev-secret-CHANGE-IN-PRODUCTION` | **[CHANGE IN PRODUCTION]** Generate with: `python -c 'import secrets; print(secrets.token_urlsafe(32))'` |
| `FIRST_ADMIN_PASSWORD` | `metrology123` | **[CHANGE IN PRODUCTION]** Set a strong password for the admin account |
| `POSTGRES_PASSWORD` | `postgres` | **[CHANGE IN PRODUCTION]** Set a strong password for the database |
| `DB_TYPE` | `sqlite` | Change to `postgresql` for Docker Compose deployment |
| `POSTGRES_SERVER` | `localhost` | Change to `mobi_db` (Docker Compose service name) |
| `CELERY_BROKER_URL` | `redis://localhost:6379/0` | Change to `redis://mobi_redis:6379/0` |
| `CELERY_RESULT_BACKEND` | `redis://localhost:6379/0` | Change to `redis://mobi_redis:6379/0` |

> **Security Warning:** `SECRET_KEY` and `FIRST_ADMIN_PASSWORD` must be changed before production use. Default values are for development only.

For a complete environment variable reference, see [Environment Variables](environment-variables.md).

## Step 3: Start Services (Option A: GHCR Pull - Recommended)

**This is the recommended deployment path.** Pre-built images are pulled from GitHub Container Registry, providing faster deployment and verified builds.

Run the following command from the repository root:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

This command:
- Pulls pre-built images from GitHub Container Registry (GHCR)
- Starts all services in the background (the `-d` flag means "detached" — containers run without blocking your terminal)
- Uses production configuration with restart policies

**Expected output:**

```
[+] Running 6/6
 ✔ Container mobi_db           Started
 ✔ Container mobi_redis         Started
 ✔ Container mobi_backend       Started
 ✔ Container mobi_frontend      Started
 ✔ Container mobi_worker        Started
 ✔ Container mobi_gpu_worker    Started (or skipped if no GPU)
```

If you don't have a GPU, the `mobi_gpu_worker` container may show an error — this is normal. All other services will work.

## Step 4: Start Services (Option B: Build from Source)

**Use this alternative if you need to customize the application or prefer to build locally.**

Run from the repository root:

```bash
docker compose up -d --build
```

This command:
- Builds Docker images from source code
- Starts all services in the background
- First build takes 5-10 minutes depending on your hardware

**Expected output:** Similar to Option A, with additional build progress messages.

**Note:** This path uses `docker-compose.yml` which includes CPU and GPU worker services separately. If you don't have a GPU, the `mobi_gpu_worker` service will fail but other services work normally.

## Step 5: Verify Deployment

### Check Container Status

All containers should be running:

```bash
docker compose ps
```

**Expected output:**

```
NAME                IMAGE                  STATUS
mobi_backend        mobi-backend:latest    Up 30 seconds
mobi_db             postgres:15-alpine     Up 32 seconds
mobi_frontend       mobi-frontend:latest   Up 30 seconds
mobi_redis          redis:7-alpine         Up 32 seconds
mobi_worker         mobi-backend:latest    Up 30 seconds
```

All services should show "Up" status. If `mobi_gpu_worker` shows "Exited" and you don't have a GPU, this is expected.

### Access the Application

Open your browser and navigate to:

```
http://localhost:3000
```

You should see the Mobi login page.

### Login with Default Credentials

Use the admin credentials from your `.env` file:

- **Username:** `admin`
- **Password:** (value of `FIRST_ADMIN_PASSWORD` from `.env`, default: `metrology123`)

### Verify Full Stack

After login, verify the full stack is working:

1. **Upload a test image:** Click the upload button and select any image file
2. **Verify image appears in gallery:** The uploaded image should display in the image gallery
3. **Test measurement tools:** Open the image and verify that measurement tools (distance, angle, etc.) are available

**Expected result:** Image uploads successfully, appears in the gallery, and measurement tools load without errors.

If you reach this point, your Mobi deployment is working correctly.

## What's Next

Now that Mobi is running, consider these production hardening steps:

### HTTPS Setup

Secure your deployment with HTTPS:

- [HTTPS with Nginx](deployment/https-nginx.md) — Nginx reverse proxy with Let's Encrypt
- [HTTPS with Traefik](deployment/https-traefik.md) — Traefik reverse proxy with automatic HTTPS

### Backup and Restore

Set up regular backups:

- [Backup and Restore Guide](deployment/backup-restore.md) — Database and volume backup strategies

### Production Sizing

Adjust resources for your workload:

- [Hardware Requirements](deployment/hardware-requirements.md) — CPU, RAM, and GPU recommendations for different scales

## Troubleshooting

### Problem: Backend fails to connect to database on first startup

**Cause:** Service dependency race condition — backend starts before database is fully ready.

**Fix:** Restart the backend container:

```bash
docker compose restart backend
```

The backend will reconnect successfully. This is a common first-startup issue.

### Problem: Port already in use error

**Cause:** Another service on your host is using one of Mobi's ports (3000, 5432, 6379, or 8000).

**Fix:** Change the host port mapping in `docker-compose.yml`. For example, to change the frontend from port 3000 to 8080:

```yaml
frontend:
  ports:
    - "8080:80"  # Changed from 3000:80
```

Then restart services:

```bash
docker compose down
docker compose up -d
```

### Problem: GPU worker fails to start

**Cause:** Missing NVIDIA Container Toolkit or no GPU present.

**Fix:** If you have a GPU, install the NVIDIA Container Toolkit:

```bash
# Ubuntu/Debian
distribution=$(. /etc/os-release;echo $ID$VERSION_ID)
curl -s -L https://nvidia.github.io/nvidia-docker/gpgkey | sudo apt-key add -
curl -s -L https://nvidia.github.io/nvidia-docker/$distribution/nvidia-docker.list | sudo tee /etc/apt/sources.list.d/nvidia-docker.list
sudo apt-get update && sudo apt-get install -y nvidia-container-toolkit
sudo systemctl restart docker
```

If you don't have a GPU, this is expected behavior. All other Mobi services work without GPU — only SAM segmentation features will be unavailable.

### Problem: "Permission denied" on Docker commands

**Cause:** Your user is not in the `docker` group.

**Fix:** Add your user to the docker group:

```bash
sudo usermod -aG docker $USER
```

Log out and back in for the change to take effect. Alternatively, prefix Docker commands with `sudo`.

### Problem: Cannot login with default credentials

**Cause:** `FIRST_ADMIN_PASSWORD` in `.env` doesn't match what you're entering.

**Fix:** Check the value in `backend/.env`:

```bash
grep FIRST_ADMIN_PASSWORD backend/.env
```

Use the exact value shown. If you changed it after first startup, you may need to reset the database:

```bash
docker compose down -v  # WARNING: Deletes all data
docker compose up -d
```

### Problem: Frontend shows "Network Error" or cannot connect to backend

**Cause:** Backend service is not running or frontend is configured with wrong API URL.

**Fix:**

1. Check backend is running:
   ```bash
   docker compose ps backend
   docker compose logs backend
   ```

2. Verify backend is accessible:
   ```bash
   curl http://localhost:8000/docs
   ```

   You should see the FastAPI documentation page.

3. If accessing Mobi from a different host, set `REACT_APP_API_URL` before starting services:
   ```bash
   export REACT_APP_API_URL=http://your-server-ip:8000
   docker compose up -d --force-recreate frontend
   ```

---

**Still stuck?** Check [Environment Variables](environment-variables.md) for configuration details or [Architecture Overview](architecture/overview.md) for how components connect.

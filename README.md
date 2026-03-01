# Mobi

A self-hosted web application for image measurement and analysis. Mobi provides interactive tools for distance, angle, and area measurement on uploaded images, with image processing capabilities including threshold, edge detection, and brightness/contrast filters. It supports template matching for automated measurement detection across image sets and integrates Meta's Segment Anything Model (SAM) for AI-powered interactive image segmentation. Deployed via Docker Compose with PostgreSQL, Redis, and Celery workers.

## Key Capabilities

- Upload and organize images with nested folder structures
- Interactive measurement tools: distance, angle, area
- Image processing: threshold, edge detection, brightness/contrast filters
- Template matching for automated measurement detection across image sets
- SAM (Segment Anything Model) integration for AI-powered image segmentation (GPU optional)
- Export measurements as overlaid PNG; data export in CSV, JSON, COCO, YOLO formats
- Role-based user management (admin, engineer, operator)
- Self-hosted, supports multiple users on intranet

## Quick Start

> **Prerequisites:** Docker 20.10+, Docker Compose v2, Linux/macOS recommended

### Option A: Pre-built Images (recommended)

```bash
git clone https://github.com/subhei999/metrostudio.git
cd metrostudio
cp backend/.env.example backend/.env
# Edit backend/.env: set SECRET_KEY, FIRST_ADMIN_PASSWORD, POSTGRES_PASSWORD
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

### Option B: Build from Source

```bash
git clone https://github.com/subhei999/metrostudio.git
cd metrostudio
cp backend/.env.example backend/.env
# Edit backend/.env: set SECRET_KEY, FIRST_ADMIN_PASSWORD, POSTGRES_PASSWORD
docker compose up -d --build
```

> Open [http://localhost:3000](http://localhost:3000) and log in with username `admin` and the password you set as `FIRST_ADMIN_PASSWORD` (default: `metrology123`).

For detailed setup instructions, see [docs/quickstart.md](docs/quickstart.md).

## Documentation

**Getting Started**
- [Quickstart Guide](docs/quickstart.md) — Clone to first login
- [Environment Variables](docs/environment-variables.md) — Complete env var reference with defaults

**Architecture**
- [Architecture Overview](docs/architecture/overview.md) — Component diagram, services, volumes, networks
- [Backend Structure](docs/architecture/backend-structure.md) — FastAPI layers, API routes, auth
- [Data Flow](docs/architecture/data-flow.md) — Upload, measurement, SAM, and processing flows
- [Tech Stack](docs/tech-stack.md) — Languages, frameworks, libraries with versions

**Deployment**
- [Hardware Requirements](docs/deployment/hardware-requirements.md) — CPU, RAM, disk, GPU specs
- [HTTPS with Nginx](docs/deployment/https-nginx.md) — Nginx reverse proxy + Let's Encrypt
- [HTTPS with Traefik](docs/deployment/https-traefik.md) — Traefik reverse proxy + automatic HTTPS
- [Backup and Restore](docs/deployment/backup-restore.md) — Database and volume backup/restore

**Operations**
- [User Management](docs/operations/user-management.md) — First admin, roles, user lifecycle
- [Troubleshooting](docs/operations/troubleshooting.md) — Common failures and fixes
- [Upgrading](docs/operations/upgrading.md) — Update without data loss

## Support

For bug reports and feature requests, open an issue on [GitHub Issues](https://github.com/subhei999/metrostudio/issues).

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

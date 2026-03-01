# Hardware Requirements

This document specifies the minimum hardware and software requirements to run Mobi.

## Minimum Requirements

These are the minimum specifications needed to run Mobi with basic functionality:

| Component | Requirement | Notes |
|-----------|-------------|-------|
| CPU | 4 cores | Intel/AMD x86_64 architecture |
| RAM | 8 GB | Shared between all services |
| Storage | 50 GB + image storage | Base installation requires 50 GB; plan generous additional storage based on expected image volume |
| Operating System | Linux | Ubuntu 20.04+, Debian 11+, RHEL 8+, or equivalent |
| Docker Engine | 24.0+ | Required for containerized deployment |
| Docker Compose | v2 | Built into modern Docker CLI |
| Network | Stable internet connection | Required for initial image pulls and updates |

**Storage Planning:** The 50 GB base requirement covers Docker images, application code, and PostgreSQL database. Image storage grows based on usage—plan generously depending on your expected image upload volume.

**Version Verification:**

Check installed versions with these commands:

```bash
docker --version
docker compose version
```

## GPU Requirements

A GPU is **recommended for full functionality** but not required. Mobi will run without a GPU, but some features will be unavailable.

### GPU Specifications

For GPU-accelerated features:

- **GPU:** NVIDIA GPU with 4 GB+ VRAM
- **Driver:** NVIDIA Container Toolkit installed on host system
- **Installation:** Follow the [official NVIDIA Container Toolkit installation guide](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html)

### Feature Availability

| Feature | Without GPU | With GPU |
|---------|-------------|----------|
| SAM interactive segmentation | Not available | Full functionality |
| Edge detection | Available | Available |
| Template matching | Available | Available |
| Measurement tools | Available | Available |
| Image upload/viewing | Available | Available |
| Image annotation | Available | Available |

**Summary:** Mobi's core measurement and analysis features work without a GPU. GPU acceleration is required only for SAM (Segment Anything Model) interactive segmentation.

## Cloud VM Equivalents

### CPU-Only Deployments

For running Mobi without GPU features:

| Provider | Instance Type | Specifications | Notes |
|----------|---------------|----------------|-------|
| AWS | t3.xlarge | 4 vCPU, 16 GB RAM | Burstable performance |
| GCP | n1-standard-4 | 4 vCPU, 15 GB RAM | Standard compute |
| Azure | Standard_B4ms | 4 vCPU, 16 GB RAM | Burstable B-series |
| DigitalOcean | CPU-Optimized 4GB | 4 vCPU, 8 GB RAM | Minimum spec |

### GPU-Enabled Deployments

For running Mobi with full SAM functionality:

| Provider | Instance Type | GPU | Notes |
|----------|---------------|-----|-------|
| AWS | p3.2xlarge | NVIDIA V100 (16 GB) | High-performance option |
| AWS | g4dn.xlarge | NVIDIA T4 (16 GB) | Cost-effective GPU option |
| GCP | n1-standard-4 + T4 | NVIDIA T4 (16 GB) | Attach T4 GPU to standard instance |
| Azure | NC4as_T4_v3 | NVIDIA T4 (16 GB) | T4-based NC series |

**Note:** GPU instances are significantly more expensive than CPU-only instances. Evaluate whether your use case requires SAM segmentation before provisioning GPU resources.

## Docker Prerequisites

### Docker Engine

Mobi requires Docker Engine 24.0 or later. Earlier versions may work but are not tested.

**Installation:** Follow the [official Docker installation guide](https://docs.docker.com/engine/install/) for your Linux distribution.

### Docker Compose

Mobi uses Docker Compose v2, which is built into the modern Docker CLI. The `docker compose` command (with a space) is used instead of the legacy `docker-compose` standalone tool.

**Verification:**

```bash
docker compose version
# Expected output: Docker Compose version v2.x.x
```

If you see an error, ensure you have Docker Engine 24.0+ installed, which includes Compose v2 by default.

### NVIDIA Container Toolkit (GPU Only)

If you plan to use GPU features, install the NVIDIA Container Toolkit on your host system:

1. Follow the [official installation guide](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html)
2. Verify installation: `nvidia-smi` should show your GPU
3. Test Docker GPU access: `docker run --rm --gpus all nvidia/cuda:11.8.0-base-ubuntu22.04 nvidia-smi`

## Network Requirements

- **Internet access** required for initial setup to pull Docker images from Docker Hub and GitHub Container Registry
- **Firewall:** Open port 3000 (frontend) and optionally port 8000 (backend API) if accessing Mobi from other machines
- **Bandwidth:** Minimal for normal operation; initial image pulls require ~2-4 GB depending on GPU support

## Next Steps

After verifying your system meets these requirements:

1. See [Quickstart Guide](../quickstart.md) for installation instructions
2. See [Environment Variables](../environment-variables.md) for configuration options
3. See [Backup and Restore](backup-restore.md) for data protection procedures

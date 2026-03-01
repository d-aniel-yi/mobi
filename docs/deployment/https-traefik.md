# HTTPS Setup with Traefik and Let's Encrypt

This guide covers Traefik reverse proxy with automatic Let's Encrypt. Traefik is recommended if you're already familiar with it or managing multiple services. For most deployments, [Nginx](https-nginx.md) is simpler.

## When to Choose Traefik

- Already using Traefik for other services on this server
- Managing multiple Docker applications on the same host
- Prefer label-based configuration over config files
- Want a single-container solution (no separate certbot)

## Prerequisites

- Mobi running via Docker Compose (see [Quickstart Guide](../quickstart.md))
- A domain name pointing to your server (DNS A record)
- Ports 80 and 443 available on your server
- Root or sudo access to your server

**DNS Configuration:**
Ensure your domain's DNS A record points to your server's public IP address. DNS propagation can take up to 48 hours. Verify with `dig yourdomain.com` or `nslookup yourdomain.com`.

## Step 1: Create Traefik Configuration

Create the Traefik configuration directory and files:

```bash
mkdir -p traefik
```

Create `traefik/traefik.yml`:

```yaml
api:
  dashboard: true
  insecure: false

entryPoints:
  web:
    address: ":80"
    http:
      redirections:
        entryPoint:
          to: websecure
          scheme: https
  websecure:
    address: ":443"

providers:
  docker:
    exposedByDefault: false

certificatesResolvers:
  letsencrypt:
    acme:
      email: admin@example.com
      storage: /acme.json
      httpChallenge:
        entryPoint: web
```

**Important:** Replace `admin@example.com` with your actual email address for Let's Encrypt notifications.

**Configuration explanation:**

| Section | Purpose |
|---------|---------|
| `entryPoints.web` | Listens on port 80, redirects all HTTP to HTTPS |
| `entryPoints.websecure` | Listens on port 443 for HTTPS traffic |
| `providers.docker` | Discovers services via Docker labels; `exposedByDefault: false` means only labeled services are exposed |
| `certificatesResolvers.letsencrypt` | Handles automatic certificate issuance and renewal via HTTP challenge |

Create the ACME certificate storage file with correct permissions:

```bash
touch traefik/acme.json
chmod 600 traefik/acme.json
```

**Note:** The `chmod 600` is required. Traefik will refuse to start if `acme.json` has world-readable permissions.

## Step 2: Create Docker Compose Overlay

Create `docker-compose.https-traefik.yml` in your project root:

```yaml
services:
  traefik:
    image: traefik:v3.2
    container_name: mobi_traefik
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - ./traefik/acme.json:/acme.json
      - ./traefik/traefik.yml:/etc/traefik/traefik.yml:ro
    networks:
      - mobi_network

  frontend:
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.frontend.rule=Host(`mobi.example.com`)"
      - "traefik.http.routers.frontend.entrypoints=websecure"
      - "traefik.http.routers.frontend.tls.certresolver=letsencrypt"
      - "traefik.http.services.frontend.loadbalancer.server.port=80"

  backend:
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.backend.rule=Host(`mobi.example.com`) && PathPrefix(`/api`)"
      - "traefik.http.routers.backend.entrypoints=websecure"
      - "traefik.http.routers.backend.tls.certresolver=letsencrypt"
      - "traefik.http.services.backend.loadbalancer.server.port=8000"
```

**Important:** Replace `mobi.example.com` with your actual domain in all labels.

**Label explanation:**

| Label | Purpose |
|-------|---------|
| `traefik.enable=true` | Tells Traefik to route traffic to this service |
| `traefik.http.routers.*.rule` | Defines when to route to this service (domain match, path prefix) |
| `traefik.http.routers.*.entrypoints` | Use HTTPS entrypoint |
| `traefik.http.routers.*.tls.certresolver` | Use Let's Encrypt for SSL certificates |
| `traefik.http.services.*.loadbalancer.server.port` | Container port to forward traffic to |

## Step 3: Start with HTTPS

Start all services with Traefik HTTPS:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.https-traefik.yml up -d
```

This command combines your base configuration, production settings, and Traefik HTTPS overlay. Traefik will automatically request a Let's Encrypt certificate for your domain on first startup.

**Verify HTTPS is working:**

1. Visit `https://yourdomain.com` in your browser
2. Check for the padlock icon indicating a secure connection
3. Verify you can access the Mobi application
4. Check that HTTP redirects to HTTPS: `curl -I http://yourdomain.com`

**Check service status:**

```bash
docker compose ps
docker compose logs traefik
```

## Certificate Renewal

Traefik handles certificate renewal automatically via ACME. No cron jobs or manual intervention needed.

Certificates are renewed automatically before expiration. You can verify certificate status by checking the `acme.json` file:

```bash
# Check certificate expiry (requires jq)
cat traefik/acme.json | jq '.letsencrypt.Certificates[0].domain'
```

Or check Traefik logs for renewal activity:

```bash
docker compose logs traefik | grep -i "certificate"
```

## Troubleshooting

**Certificate request fails:**
- Verify DNS points to your server: `dig yourdomain.com`
- Ensure ports 80 and 443 are open
- Check `acme.json` permissions: `ls -la traefik/acme.json` (must be `600`)
- Check Traefik logs: `docker compose logs traefik`

**503 Service Unavailable:**
- Verify frontend and backend containers are running: `docker compose ps`
- Check labels match your domain exactly
- Ensure all services are on `mobi_network`: `docker network inspect mobi_network`

**Traefik won't start:**
- Check `acme.json` permissions (must be `chmod 600`)
- Validate `traefik.yml` syntax
- Ensure ports 80/443 are not in use by another service

## Next Steps

- Configure firewall rules to only allow ports 80 and 443
- Set up monitoring for Traefik health
- Review [Backup and Restore](backup-restore.md) for data protection

# HTTPS Setup with Nginx and Let's Encrypt

This guide covers Nginx reverse proxy with Let's Encrypt SSL. Nginx is the recommended option for most deployments. For Traefik, see [Traefik Setup](https-traefik.md).

## Prerequisites

- Mobi running via Docker Compose (see [Quick Start](../README.md))
- A domain name pointing to your server (DNS A record)
- Ports 80 and 443 available on your server
- Root or sudo access to your server

**DNS Configuration:**
Ensure your domain's DNS A record points to your server's public IP address. DNS propagation can take up to 48 hours. You can verify DNS propagation using `dig yourdomain.com` or `nslookup yourdomain.com`.

## Step 1: Create Nginx Configuration

Create the Nginx configuration directory and file:

```bash
mkdir -p nginx/conf.d
```

Create `nginx/conf.d/mobi.conf` with the following content:

```nginx
server {
    listen 80;
    server_name mobi.example.com;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    server_name mobi.example.com;

    ssl_certificate /etc/letsencrypt/live/mobi.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/mobi.example.com/privkey.pem;

    location / {
        proxy_pass http://mobi_frontend:80;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        proxy_pass http://mobi_backend:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

**Important:** Replace `mobi.example.com` with your actual domain throughout the configuration file.

**Configuration explanation:**
- First server block handles HTTP traffic, redirects to HTTPS after ACME challenge
- Second server block handles HTTPS traffic, proxies to frontend and backend
- Frontend serves from root path `/`
- Backend API serves from `/api/` path

## Step 2: Create Docker Compose Overlay

Create `docker-compose.https-nginx.yml` in your project root:

```yaml
services:
  nginx:
    image: nginx:latest
    container_name: mobi_nginx
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./certbot/conf:/etc/letsencrypt:ro
      - ./certbot/www:/var/www/certbot:ro
    depends_on:
      - frontend
      - backend
    networks:
      - mobi_network

  certbot:
    image: certbot/certbot:latest
    container_name: mobi_certbot
    volumes:
      - ./certbot/conf:/etc/letsencrypt
      - ./certbot/www:/var/www/certbot
```

**Overlay approach:**
Docker Compose overlays let you extend your base configuration without modifying it. Use multiple `-f` flags to combine configurations:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.https-nginx.yml up -d
```

This approach keeps your base configuration clean and allows different deployment scenarios (dev, prod, https, etc.).

## Step 3: Obtain SSL Certificate

Before starting Nginx with HTTPS, obtain your initial SSL certificate from Let's Encrypt:

```bash
# Create directories for certbot
mkdir -p certbot/conf certbot/www

# Request certificate (replace mobi.example.com with your domain)
docker compose -f docker-compose.yml -f docker-compose.https-nginx.yml run --rm certbot \
  certonly --webroot --webroot-path=/var/www/certbot \
  --email admin@example.com \
  --agree-tos --no-eff-email \
  -d mobi.example.com
```

**Important:** Replace `admin@example.com` with your actual email address and `mobi.example.com` with your domain.

Verify the certificate was obtained:

```bash
ls -la certbot/conf/live/mobi.example.com/
```

You should see `fullchain.pem` and `privkey.pem` files.

## Step 4: Start with HTTPS

Now start all services with HTTPS enabled:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.https-nginx.yml up -d
```

Verify HTTPS is working:

1. Visit `https://yourdomain.com` in your browser
2. Check for the padlock icon indicating secure connection
3. Verify you can access the Mobi application
4. Check that HTTP traffic redirects to HTTPS: `curl -I http://yourdomain.com`

Check service status:

```bash
docker compose ps
docker compose logs nginx
```

## Certificate Renewal

Let's Encrypt certificates expire after 90 days. Certbot automatically handles renewals, but you need to ensure the renewal command runs periodically.

### Manual Renewal

To manually renew certificates:

```bash
docker compose -f docker-compose.yml -f docker-compose.https-nginx.yml run --rm certbot renew
docker compose restart nginx
```

### Automatic Renewal with Cron

Add a cron job to automatically renew certificates every 60 days:

```bash
# Edit crontab
crontab -e

# Add this line (runs at midnight on day 1 and 61 of every 120-day period)
0 0 */60 * * cd /path/to/mobi && docker compose -f docker-compose.yml -f docker-compose.https-nginx.yml run --rm certbot renew && docker compose restart nginx
```

Replace `/path/to/mobi` with the actual path to your Mobi installation.

Certbot will only renew certificates that are close to expiration, so it's safe to run the renewal command frequently.

## Production Hardening: Remove Direct Port Exposure

Once Nginx is handling all traffic, you can remove direct port mappings from the frontend and backend services for additional security. This ensures all traffic flows through the reverse proxy.

In your `docker-compose.prod.yml` or create a new overlay file, override the port mappings:

```yaml
services:
  frontend:
    ports: []  # Remove port 3000 exposure

  backend:
    ports: []  # Remove port 8000 exposure
```

The frontend and backend will still be accessible through Nginx on the `mobi_network`, but won't be directly accessible from the host.

**Note:** Keep database and Redis port mappings only if you need direct access for administration. Otherwise, remove those as well.

## Troubleshooting

**Certificate request fails:**
- Verify DNS points to your server: `dig yourdomain.com`
- Ensure ports 80 and 443 are open: `sudo netstat -tlnp | grep ':80\|:443'`
- Check firewall rules: `sudo ufw status` (if using UFW)

**Nginx fails to start:**
- Check Nginx logs: `docker compose logs nginx`
- Verify certificate files exist in `certbot/conf/live/yourdomain.com/`
- Ensure domain in `nginx/conf.d/mobi.conf` matches your certificate domain

**502 Bad Gateway:**
- Verify backend and frontend containers are running: `docker compose ps`
- Check container names match: `mobi_backend` and `mobi_frontend`
- Verify all services are on `mobi_network`: `docker network inspect mobi_network`

## Next Steps

- Configure firewall rules to only allow ports 80 and 443
- Set up monitoring for certificate expiration
- Consider adding security headers to Nginx configuration
- Review [Production Deployment Guide](production.md) for additional hardening

# Upgrading Mobi

This guide covers how to upgrade Mobi to the latest version without data loss.

For initial deployment, see [Quick Start](../quickstart.md). For backup procedures before upgrading, see [Backup and Restore](../deployment/backup-restore.md). For general troubleshooting, see [Troubleshooting](troubleshooting.md).

## Overview

Mobi uses `:latest` Docker image tags. There are no versioned releases or changelogs — upgrading means pulling the latest images and applying any database migrations.

**Important:** Database migrations do NOT run automatically on startup. Mobi uses `Base.metadata.create_all()` at startup, which only creates missing tables — it does not alter existing ones. If a new version includes schema changes, you must run Alembic migrations manually.

## Before You Upgrade

We recommend backing up your data before upgrading. If something goes wrong, you can restore from backup and try again.

See [Backup and Restore](../deployment/backup-restore.md) for backup procedures.

Backup is recommended, not required. If you have no critical data at risk, you can upgrade directly.

## Upgrade Procedure

```bash
# 1. Pull latest images
docker compose pull

# 2. Apply database migrations
docker compose run --rm backend python -m alembic upgrade head

# 3. Restart services with new images
docker compose up -d
```

**Step 2 is critical.** Skipping it may cause errors if the new version includes schema changes. Run migrations even if you're unsure whether schema changes exist — Alembic is a no-op if the database is already up to date.

Alternative migration command (runs the same migrations):

```bash
docker compose run --rm backend python scripts/apply_migrations.py
```

### Verify After Restart

After step 3, verify the backend is healthy:

```bash
curl http://localhost:8000/health
```

Expected response:

```json
{"status": "ok", "database": "connected", ...}
```

If the health check fails, check backend logs:

```bash
docker compose logs --tail 50 backend
```

## Rollback

If the upgrade causes issues, restore from your pre-upgrade backup.

1. Stop services:

   ```bash
   docker compose down
   ```

2. Restore the database from backup — see [Backup and Restore](../deployment/backup-restore.md)

3. Restore uploaded files from backup if needed

4. Restart services:

   ```bash
   docker compose up -d
   ```

> **Note:** `alembic downgrade` is available but not recommended as a primary rollback path. Backup restore is simpler and more reliable.

## Troubleshooting Upgrades

**Migration fails**

Check the migration output for which migration failed:

```bash
docker compose run --rm backend python -m alembic upgrade head
```

The error message will indicate which migration file failed and why. Fix the underlying issue (disk space, permissions, database connectivity) before retrying.

**Check current migration state**

```bash
docker compose run --rm backend python -m alembic current
```

This shows which migration the database is currently at.

**Application errors after upgrade**

Check backend logs for startup errors:

```bash
docker compose logs --tail 50 backend
```

Common causes: schema mismatch (migration not run), missing environment variable, or container image pull issue.

For general troubleshooting, see [Troubleshooting](troubleshooting.md).

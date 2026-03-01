# Backup and Restore

This document explains how to back up and restore Mobi data, including database, uploaded files, and application data.

## Overview

Mobi stores data in three locations:

- **PostgreSQL database** (`postgres_data` volume) — stores all metadata, measurements, annotations, and user data
- **Uploaded files** (`uploads` volume) — stores uploaded images and processed files
- **Application data** (`mobi_data` volume) — stores application state and cached data

A complete backup includes all three components. This document covers both manual backup procedures and automated backup scripts.

## Manual Backup

Manual backups help you understand the backup process before automating it. Each command is explained so you can customize the process for your needs.

### Database Backup

Back up the PostgreSQL database using `pg_dump`:

```bash
docker exec mobi_db pg_dump -U postgres metrostudio | gzip > backup_$(date +%Y%m%d).sql.gz
```

**Explanation:**
- `docker exec mobi_db` — runs command inside the database container
- `pg_dump -U postgres metrostudio` — creates a logical backup of the `metrostudio` database as user `postgres`
- `| gzip` — compresses the SQL dump to save space
- `> backup_$(date +%Y%m%d).sql.gz` — saves to a timestamped file (e.g., `backup_20260217.sql.gz`)

The resulting `.sql.gz` file contains all database tables, indexes, and data in compressed SQL format.

### Uploaded Files Backup

Back up the `uploads` volume containing user-uploaded images:

```bash
docker run --rm -v uploads:/data -v $(pwd):/backup ubuntu tar czf /backup/uploads_$(date +%Y%m%d).tar.gz -C /data .
```

**Explanation:**
- `docker run --rm` — runs a temporary container that's removed after completion
- `-v uploads:/data` — mounts the `uploads` Docker volume to `/data` in the container
- `-v $(pwd):/backup` — mounts your current directory to `/backup` in the container
- `ubuntu tar czf` — uses Ubuntu image to create a compressed tarball
- `/backup/uploads_$(date +%Y%m%d).tar.gz` — output filename with timestamp
- `-C /data .` — changes to `/data` directory and archives all contents

### Application Data Backup

Back up the `mobi_data` volume containing application state:

```bash
docker run --rm -v mobi_data:/data -v $(pwd):/backup ubuntu tar czf /backup/data_$(date +%Y%m%d).tar.gz -C /data .
```

**Explanation:** Same approach as uploaded files backup, but targets the `mobi_data` volume instead.

### Backup Storage

Store backups in a separate location from the Mobi server:

- **Local:** External drive, NAS, or separate disk partition
- **Remote:** Rsync to remote server, upload to cloud storage (S3, Google Cloud Storage, Azure Blob Storage)
- **Offsite:** Critical for disaster recovery

**Example rsync to remote server:**

```bash
rsync -avz backup_*.sql.gz uploads_*.tar.gz data_*.tar.gz user@backupserver:/backups/mobi/
```

## Automated Backup Script

The `backup.sh` script automates the backup process and includes 30-day retention management.

### backup.sh Script

Save this script as `backup.sh` in your Mobi installation directory:

```bash
#!/bin/bash
set -e

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
DB_CONTAINER="mobi_db"
DB_USER="postgres"
DB_NAME="metrostudio"

mkdir -p "$BACKUP_DIR"

echo "Backing up database..."
docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "$BACKUP_DIR/db_${TIMESTAMP}.sql.gz"

echo "Backing up uploaded files..."
docker run --rm -v uploads:/data -v "$(pwd)/$BACKUP_DIR":/backup ubuntu tar czf "/backup/uploads_${TIMESTAMP}.tar.gz" -C /data .

echo "Backing up application data..."
docker run --rm -v mobi_data:/data -v "$(pwd)/$BACKUP_DIR":/backup ubuntu tar czf "/backup/data_${TIMESTAMP}.tar.gz" -C /data .

echo "Cleaning up old backups (older than 30 days)..."
find "$BACKUP_DIR" -name "*.gz" -type f -mtime +30 -delete

echo "Backup complete: $BACKUP_DIR"
echo "  - db_${TIMESTAMP}.sql.gz"
echo "  - uploads_${TIMESTAMP}.tar.gz"
echo "  - data_${TIMESTAMP}.tar.gz"
```

### Using the Backup Script

1. **Save the script:**

   ```bash
   # In your Mobi installation directory
   nano backup.sh
   # Paste the script above, save and exit
   ```

2. **Make executable:**

   ```bash
   chmod +x backup.sh
   ```

3. **Run manually:**

   ```bash
   ./backup.sh
   ```

4. **Custom backup directory (optional):**

   ```bash
   BACKUP_DIR=/mnt/backups/mobi ./backup.sh
   ```

The script creates a `backups/` subdirectory by default and automatically deletes backups older than 30 days.

## Scheduling with Cron

Automate daily backups using cron:

1. **Edit crontab:**

   ```bash
   crontab -e
   ```

2. **Add this line for daily 2 AM backups:**

   ```
   0 2 * * * /path/to/mobi/backup.sh >> /var/log/mobi-backup.log 2>&1
   ```

   Replace `/path/to/mobi` with your actual Mobi installation path.

3. **Save and exit**

**Explanation:**
- `0 2 * * *` — runs at 2:00 AM every day
- `/path/to/mobi/backup.sh` — full path to backup script
- `>> /var/log/mobi-backup.log` — appends output to log file
- `2>&1` — captures both stdout and stderr

**Verify cron job:**

```bash
crontab -l
```

**Check backup logs:**

```bash
tail -f /var/log/mobi-backup.log
```

## Restore Procedures

Restoring from backup requires stopping application services, restoring data, and restarting services.

### Automated Restore Script

The `restore.sh` script automates the restore process.

### restore.sh Script

Save this script as `restore.sh` in your Mobi installation directory:

```bash
#!/bin/bash
set -e

DB_BACKUP="$1"
UPLOADS_BACKUP="$2"
DATA_BACKUP="${3:-}"

if [ -z "$DB_BACKUP" ] || [ -z "$UPLOADS_BACKUP" ]; then
  echo "Usage: ./restore.sh <db_backup.sql.gz> <uploads_backup.tar.gz> [data_backup.tar.gz]"
  exit 1
fi

DB_CONTAINER="mobi_db"
DB_USER="postgres"
DB_NAME="metrostudio"

echo "Stopping application services..."
docker compose stop backend frontend cpu_worker gpu_worker

echo "Restoring database from $DB_BACKUP..."
gunzip < "$DB_BACKUP" | docker exec -i "$DB_CONTAINER" psql -U "$DB_USER" "$DB_NAME"

echo "Restoring uploaded files from $UPLOADS_BACKUP..."
docker run --rm -v uploads:/data -v "$(pwd)":/backup ubuntu bash -c "rm -rf /data/* && tar xzf /backup/$UPLOADS_BACKUP -C /data"

if [ -n "$DATA_BACKUP" ]; then
  echo "Restoring application data from $DATA_BACKUP..."
  docker run --rm -v mobi_data:/data -v "$(pwd)":/backup ubuntu bash -c "rm -rf /data/* && tar xzf /backup/$DATA_BACKUP -C /data"
fi

echo "Restarting services..."
docker compose start backend frontend cpu_worker gpu_worker

echo "Restore complete!"
echo "Verify at http://localhost:3000"
```

### Using the Restore Script

1. **Save the script:**

   ```bash
   nano restore.sh
   # Paste the script above, save and exit
   ```

2. **Make executable:**

   ```bash
   chmod +x restore.sh
   ```

3. **Run restore:**

   ```bash
   ./restore.sh backups/db_20260217_020000.sql.gz backups/uploads_20260217_020000.tar.gz backups/data_20260217_020000.tar.gz
   ```

   The third argument (application data) is optional.

### Manual Restore Commands

If you prefer manual restoration or need to customize the process:

#### 1. Stop Application Services

```bash
docker compose stop backend frontend cpu_worker gpu_worker
```

**Note:** Keep the database container (`mobi_db`) running so we can restore data to it.

#### 2. Restore Database

```bash
gunzip < backup_20260217.sql.gz | docker exec -i mobi_db psql -U postgres metrostudio
```

**Explanation:**
- `gunzip <` — decompresses the backup file
- `docker exec -i mobi_db` — runs command interactively in database container
- `psql -U postgres metrostudio` — restores SQL dump to the `metrostudio` database

**Warning:** This restores over the existing database. The database must exist first. If you need to drop and recreate:

```bash
docker exec -i mobi_db psql -U postgres -c "DROP DATABASE IF EXISTS metrostudio;"
docker exec -i mobi_db psql -U postgres -c "CREATE DATABASE metrostudio;"
gunzip < backup_20260217.sql.gz | docker exec -i mobi_db psql -U postgres metrostudio
```

#### 3. Restore Uploaded Files

```bash
docker run --rm -v uploads:/data -v $(pwd):/backup ubuntu bash -c "rm -rf /data/* && tar xzf /backup/uploads_20260217.tar.gz -C /data"
```

**Explanation:**
- `rm -rf /data/*` — clears existing files
- `tar xzf` — extracts compressed tarball
- `-C /data` — extracts to the volume mount point

#### 4. Restore Application Data (Optional)

```bash
docker run --rm -v mobi_data:/data -v $(pwd):/backup ubuntu bash -c "rm -rf /data/* && tar xzf /backup/data_20260217.tar.gz -C /data"
```

#### 5. Restart Services

```bash
docker compose start backend frontend cpu_worker gpu_worker
```

Or restart all services:

```bash
docker compose restart
```

### Verify Restoration

After restore completes, verify that Mobi is working correctly:

1. **Access Mobi:** Navigate to `http://localhost:3000`

2. **Login:** Verify you can log in with existing credentials

3. **Check images:** Browse to a project that had uploaded images—verify images appear correctly

4. **Check measurements:** Open an image with measurements—verify measurement data is intact

5. **Check annotations:** Verify annotations and segmentation masks appear correctly

6. **Test upload:** Upload a new test image to verify write operations work

**Restoration testing:** It's recommended to test the restore procedure quarterly on a separate test instance to ensure backups are valid and the restore process works.

## Environment Migration

To migrate Mobi to a new server:

1. **On the old server:** Create a full backup using `backup.sh`
2. **Copy backups to new server:** Use rsync, scp, or cloud storage
3. **On the new server:** Deploy Mobi following the [Quickstart Guide](../quickstart.md)
4. **On the new server:** Run `restore.sh` with your backup files before first use
5. **Verify:** Complete all verification steps above

This allows you to move Mobi between servers or migrate from a test environment to production.

## Backup Best Practices

- **Test restores regularly** — Verify backups are valid by restoring to a test instance quarterly
- **Multiple backup locations** — Store backups in at least two locations (local + remote or local + cloud)
- **Monitor backup success** — Check cron logs regularly to ensure backups are completing successfully
- **Document restore procedures** — Ensure your team knows how to restore from backup in an emergency
- **Backup before upgrades** — Always create a backup before upgrading Mobi to a new version
- **Retention policy** — The default 30-day retention may need adjustment based on your compliance requirements

## Troubleshooting

### Backup Issues

**Problem:** `pg_dump` fails with "role does not exist"

**Solution:** Verify the database user in the backup script matches your Docker Compose configuration. Check `docker-compose.yml` for `POSTGRES_USER`.

**Problem:** Volume backup creates empty tarball

**Solution:** Ensure Mobi services are running when backing up volumes, or that the volumes contain data. Check volume contents:

```bash
docker run --rm -v uploads:/data ubuntu ls -lah /data
```

### Restore Issues

**Problem:** Database restore fails with "database does not exist"

**Solution:** The target database must exist before restoring. See the manual restore section for database creation commands.

**Problem:** Services fail to start after restore

**Solution:** Check service logs:

```bash
docker compose logs backend
docker compose logs frontend
```

Common issues: file permissions, volume mount problems, database connection errors.

**Problem:** Images don't appear after restore

**Solution:** Verify the `uploads` volume was restored correctly and that file permissions are correct. Check backend logs for file access errors.

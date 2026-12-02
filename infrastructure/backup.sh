#!/bin/sh
# Back up the SQLite database, APP_KEY, and uploaded documents from a running Docker Compose stack.
# Usage: ./infrastructure/backup.sh [backup-dir]
set -eu

BACKUP_DIR="${1:-./backups/$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

# Safe online SQLite snapshot (works while api and worker are running)
docker compose exec -T api php -r '
  $db = new PDO("sqlite:" . getenv("DB_DATABASE"));
  $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
  @unlink("/tmp/database-backup.sqlite");
  $db->exec("VACUUM INTO \"/tmp/database-backup.sqlite\"");
'
docker compose exec -T api cat /tmp/database-backup.sqlite > "$BACKUP_DIR/database.sqlite"
docker compose exec -T api rm -f /tmp/database-backup.sqlite

# Application key (keep secret; needed to decrypt/verify tokens and sessions)
docker compose exec -T api cat /var/lib/khmerdocs/app.key > "$BACKUP_DIR/app.key"
chmod 600 "$BACKUP_DIR/app.key" "$BACKUP_DIR/database.sqlite"

# Private uploaded documents
docker compose exec -T api tar -C /srv/khmerdocs/backend/storage/app/private -czf - . > "$BACKUP_DIR/documents.tar.gz"
chmod 600 "$BACKUP_DIR/documents.tar.gz"

echo "Backup written to $BACKUP_DIR"

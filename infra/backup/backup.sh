#!/bin/sh
# Daily compressed mongodump with retention. Writes a Prometheus textfile metric so a missed backup raises an alert.
set -u
BACKUP_DIR=/backups
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-86400}"

while true; do
  ts=$(date -u +%Y%m%dT%H%M%SZ)
  file="$BACKUP_DIR/portfolio-$ts.archive.gz"
  if mongodump --uri="$MONGO_URI" --archive="$file.tmp" --gzip --quiet && mv "$file.tmp" "$file"; then
    echo "backup ok: $file ($(du -h "$file" | cut -f1))"
    printf '# TYPE backup_last_success_timestamp_seconds gauge\nbackup_last_success_timestamp_seconds %s\n' "$(date +%s)" > /textfile/backup.prom.tmp \
      && mv /textfile/backup.prom.tmp /textfile/backup.prom
    find "$BACKUP_DIR" -name 'portfolio-*.archive.gz' -mtime +"$RETENTION_DAYS" -delete
  else
    echo "backup FAILED at $ts" >&2
    rm -f "$file.tmp"
  fi
  sleep "$INTERVAL_SECONDS"
done

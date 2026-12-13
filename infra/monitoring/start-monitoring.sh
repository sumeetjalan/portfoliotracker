#!/usr/bin/env bash
# Starts Prometheus/Alertmanager/Grafana/exporters. The prod stack (infra/docker-compose.yml) must already be running.
set -euo pipefail
cd "$(dirname "$0")"
if grep -q CHANGE_ME alertmanager.yml; then
  echo "Edit alertmanager.yml first (CHANGE_ME placeholders remain); alerts would go nowhere." >&2
  exit 1
fi
docker compose --env-file ../.env.prod -f docker-compose.monitoring.yml up -d
echo "Grafana:    http://127.0.0.1:3000  (SSH tunnel: ssh -L 3000:127.0.0.1:3000 user@host)"
echo "Prometheus: http://127.0.0.1:9090"

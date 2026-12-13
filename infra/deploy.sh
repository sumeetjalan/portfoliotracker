#!/usr/bin/env bash
# Deploys TAG on the VM and rolls back to the previously healthy tag if the new one doesn't come up.
# Usage: ./deploy.sh <tag>      (run from the infra directory; needs .env.prod)
set -euo pipefail
cd "$(dirname "$0")"
NEW_TAG="${1:?usage: deploy.sh <tag>}"
STATE=.last_good_tag
PREV_TAG="$(cat "$STATE" 2>/dev/null || true)"
compose() { TAG="$1" docker compose --env-file .env.prod "${@:2}"; }

wait_healthy() {
  for _ in $(seq 1 30); do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose --env-file .env.prod ps -q api)" 2>/dev/null || echo starting)"
    [ "$status" = healthy ] && return 0
    sleep 5
  done
  return 1
}

echo "Deploying $NEW_TAG (previous good: ${PREV_TAG:-none})"
compose "$NEW_TAG" pull
compose "$NEW_TAG" up -d --remove-orphans
if wait_healthy; then
  echo "$NEW_TAG" > "$STATE"
  echo "Deployed $NEW_TAG"
  docker image prune -f >/dev/null
  exit 0
fi

echo "New version failed its health check." >&2
compose "$NEW_TAG" logs --tail=50 api >&2 || true
if [ -n "$PREV_TAG" ] && [ "$PREV_TAG" != "$NEW_TAG" ]; then
  echo "Rolling back to $PREV_TAG" >&2
  compose "$PREV_TAG" up -d --remove-orphans
  wait_healthy && echo "Rolled back to $PREV_TAG" >&2 || echo "Rollback is ALSO unhealthy; investigate manually" >&2
else
  echo "No previous good tag to roll back to" >&2
fi
exit 1

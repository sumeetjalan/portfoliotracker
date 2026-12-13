# Runbook: deploy, operate, monitor

Everything here is written for a single Linux VM running Docker Compose. **None of the Docker files have been run yet**
(Docker was not available where they were written): follow "First deploy" in a throwaway VM before trusting it.

## First deploy
1. VM: Ubuntu 22.04+, 2 vCPU / 4 GB RAM minimum (the monitoring stack alone uses ~1 GB). Install Docker Engine + Compose v2.
   Open ports 80 and 443 only. Point a DNS A record for your domain at the VM.
2. `sudo mkdir -p /opt/portfolio && sudo chown $USER /opt/portfolio`
3. Copy `infra/` to `/opt/portfolio/infra/` (CI does this on every deploy, or `rsync -a infra/ vm:/opt/portfolio/infra/`).
4. On the VM: `cd /opt/portfolio/infra && cp .env.prod.example .env.prod && chmod 600 .env.prod`, then fill in every value.
   Generate secrets with `openssl rand -hex 24` (hex only; the values go into a Mongo URI). `JWT_SECRET` must be 32+ chars: the API
   refuses to start in production otherwise.
5. Images: tag a release (`git tag v0.1.0 && git push --tags`) and let `.github/workflows/deploy.yml` build and push them to GHCR.
   If the GHCR packages are private, run `docker login ghcr.io` on the VM once with a read-only token.
   GitHub repo secrets needed: `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` (`ssh-keyscan host`, verify the fingerprint), `DEPLOY_USER`, `DEPLOY_HOST`.
6. First run manually to watch it: `./deploy.sh v0.1.0`. Check `docker compose --env-file .env.prod ps` and open `https://<domain>`.
7. Seed the company master (add-holding rejects unknown symbols):
   `docker compose --env-file .env.prod exec api node src/scripts/seedCompanies.js`

## Releasing and rolling back
- Release: push a `vX.Y.Z` tag. CI builds, syncs `infra/`, and runs `deploy.sh`, which waits for the API healthcheck.
- Automatic rollback: if the new API is not healthy within ~2.5 min, `deploy.sh` redeploys the previously healthy tag (kept in `.last_good_tag`) and exits non-zero.
- Manual rollback: `./deploy.sh <older-tag>` (or the workflow's "Run workflow" button with an existing tag).
- Database changes are not auto-rolled-back; keep schema changes backward compatible for one release.

## Backups
- The `backup` service writes `portfolio-<UTC timestamp>.archive.gz` to the `backups` volume daily, keeping 14 days (`BACKUP_RETENTION_DAYS`).
- **A backup on the same disk is not a disaster backup.** Copy it off the VM, e.g. nightly cron:
  `docker run --rm -v portfolio_backups:/b alpine ls /b` to find files, then `rclone`/`scp` the newest to object storage.
- Restore drill (do this once before you need it, on a scratch VM):
  ```
  docker run --rm -v portfolio_backups:/b alpine ls -1 /b            # pick a file
  docker compose --env-file .env.prod stop api
  docker compose --env-file .env.prod exec -T mongo mongorestore --uri "mongodb://root:$MONGO_ROOT_PASSWORD@localhost/?authSource=admin" \
      --archive --gzip --drop --nsInclude 'portfolio_tracker.*' < /path/to/portfolio-....archive.gz
  docker compose --env-file .env.prod start api
  ```
  (Copy the archive out of the volume first, e.g. `docker run --rm -v portfolio_backups:/b -v $PWD:/o alpine cp /b/<file> /o/`.)

## Monitoring
- Start: edit `infra/monitoring/alertmanager.yml` (replace `CHANGE_ME`), then `infra/monitoring/start-monitoring.sh`.
- Grafana and Prometheus listen on 127.0.0.1 only: `ssh -L 3000:127.0.0.1:3000 -L 9090:127.0.0.1:9090 user@vm`, then
  `http://localhost:3000` (user `admin`, password `GRAFANA_ADMIN_PASSWORD`). Dashboard: **Portfolio Tracker - Overview**.
- Metrics the API exports (`/metrics`, not reachable from the internet): request latency histogram by route/status, Node runtime
  metrics, `ingestion_runs_total`, `ingestion_duration_seconds`, `ingestion_last_success_timestamp_seconds`.
- The MongoDB, host, and container panels depend on metric names from `mongodb_exporter`, `node_exporter` and `cAdvisor` that were
  written from documentation, not checked against a running stack. If a panel is empty, query the metric in Prometheus and adjust.

| Alert | Meaning | First action |
|---|---|---|
| ApiDown / MongoDown | service not responding | `docker compose ps`, `logs --tail=100 api` / `mongo` |
| HighErrorRate | >2% 5xx for 5 min | check API logs for the failing route (dashboard: by route) |
| HighLatencyP95 / EventLoopLagHigh | slow or CPU-bound API | see capacity table below |
| ProviderFailing | data source blocked or layout changed | `fetch_logs` collection for the error; see README "Live data" |
| FinancialsStale | no good financials fetch in 24h | same as above; harmless if Live is not enabled |
| BackupStale | no backup in 36h | `docker compose logs backup`; disk full? |
| DiskAlmostFull / HostCpuHigh / HostMemoryHigh | host capacity | see below |

## Load testing after deploy
Do not point the load test at production data without cleaning up: it creates accounts and holdings.
1. Use a staging copy of the stack if possible. Otherwise run off-hours.
2. Raise the per-IP limit for the test only: set `RATE_LIMIT_PER_MIN=1000000` in `.env.prod`, `docker compose --env-file .env.prod up -d api`. **Set it back afterwards.**
   Auth routes are limited separately (`AUTH_RATE_LIMIT`, default 50 per 15 min per IP); the test registers `USERS` accounts in setup, so set
   `AUTH_RATE_LIMIT=1000` too, or lower `USERS`.
3. From another machine: `cd tests && k6 run -e BASE_URL=https://<domain> -e PROFILE=baseline load/portfolio.js` (then `spike`, then `soak`).
   Watch Grafana while it runs. The thresholds in the script are the pass/fail criteria (read p95 < 500 ms, errors < 1%).
4. Clean up: `docker compose --env-file .env.prod exec api node src/scripts/cleanup-load-users.mjs --dry-run`, then without the flag.
5. Record p95/p99, error rate, and where the first saturation appears (API CPU/event loop vs Mongo) in this file for later comparison.

## Capacity and scaling
- Target: 50 concurrent users, read p95 < 500 ms. A single API container on 2 vCPU should handle this with wide margin for this workload,
  but that is unmeasured on real hardware: the only numbers so far are from an in-memory, single-machine run.
- Scale up (bigger VM) when HostCpuHigh fires repeatedly or event-loop lag stays above 200 ms.
- Scale out (more `api` containers behind nginx) needs two changes first: (1) run the scheduler on exactly one instance
  (`ENABLE_SCHEDULER=false` on the rest), (2) rate limiting is in-memory per instance, so per-IP limits multiply by the replica count.

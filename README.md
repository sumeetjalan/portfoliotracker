# Portfolio Tracker (MERN)

Track news and financial ratios (PE, P/B, ROE, ROCE, revenue growth, profit margin) for an Indian stock portfolio. See [docs/PLAN.md](docs/PLAN.md).

## Dev
    cp .env.example .env
    cd server && npm i && npm run dev      # needs MongoDB at MONGO_URI
    cd client && npm i && npm run dev      # http://localhost:5173
    # or: docker compose -f infra/docker-compose.dev.yml up --build

## Live data
Set `LIVE_DATA_PROVIDER=moneycontrol` in `.env` to enable the Live toggle.
The provider ([server/src/providers/moneycontrol.js](server/src/providers/moneycontrol.js)) reads one public Moneycontrol page per stock:
price, market cap, book value and five years of annual consolidated sales, EBIT and net profit.

- **Working in Live mode:** PE (latest annual profit), P/B, ROE (equity approximated as BVPS x shares), revenue growth, profit margin.
- **Not available:** ROCE. Moneycontrol's balance-sheet and ratio pages load via paths its robots.txt disallows, so they are not used.
- **Not an official source.** Moneycontrol has no public API, and its terms of use could not be fetched when this was built (HTTP 503).
  Review them before relying on this. Requests are paced (2 s), cached (5 min) and identify themselves honestly.
- If the page layout changes, parsing fails loudly and the failure is recorded in the `fetch_logs` collection.
- Tests use trimmed copies of real responses captured 2026-12-13 (`server/tests/fixtures/mc-*`).

## Tests
    cd server && npm test                    # unit + API integration (in-memory MongoDB, no Docker needed)
    cd tests && npm i && npx playwright test # browser e2e; boots API + client itself, uses installed Google Chrome

## Load tests (k6)
Install [k6](https://k6.io/docs/get-started/installation/), start the API, then:

    cd tests
    k6 run -e PROFILE=smoke    load/portfolio.js   # 1 VU sanity check
    k6 run -e PROFILE=baseline load/portfolio.js   # ramp 10 -> 25 -> 50 -> 100 VUs (~7 min)
    k6 run -e PROFILE=spike    load/portfolio.js
    k6 run -e PROFILE=soak     load/portfolio.js   # 30 VUs for 30 min

Use `BASE_URL=...` to target another host and `STAGE_SCALE=0.2` for a shortened run. The API rate-limits per IP, so for
single-machine load set `RATE_LIMIT_PER_MIN=1000000` on the API first, or you will be measuring the limiter.
For a local run without Docker: `node server/scripts/e2e-stack.mjs` boots the API on :4100 with seeded companies.
Thresholds (read p95 < 500 ms, errors < 1%) come from the plan's NFRs.

## Deploy and monitor
See [docs/RUNBOOK.md](docs/RUNBOOK.md): production stack (`infra/docker-compose.yml`: Caddy TLS, nginx, API, MongoDB with auth, daily backups),
tag-driven deploys with automatic rollback, and monitoring (`infra/monitoring/`: Prometheus, Alertmanager, Grafana, exporters).
**The Docker files are unrun**: Docker was unavailable when they were written; validate on a scratch VM first.

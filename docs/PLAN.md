# Stock Portfolio Tracker (MERN) – Phase-wise Plan

## Context
Build a web app where a user enters their stock holdings (Indian NSE/BSE) and the app automatically gathers news and key financial parameters (PE, P/B, ROE, ROCE, Revenue growth, Profit margin) from official sources, stores them in MongoDB (open source NoSQL), and shows them in a simple UI. Target: personal/small group (<50 users), deployed with Docker Compose on a VM, with post-deployment monitoring under varied load.

Note: all project artifacts live in `/home/labuser/Documents/crudapplication/` (currently empty, not yet a git repo; monorepo layout: `server/`, `client/`, `infra/`, `tests/`, `docs/`). The unrelated Python project in projectA is left untouched. Node 22 is installed locally; Docker is not, so compose-based steps (dev stack, load/monitoring) need Docker installed or must run on the target VM.

## Key design decisions
- **Data approach:** fetch raw figures from official sources, compute ratios ourselves (auditable, legally safer than scraping ratio pages).
  - Prices/quotes & corporate announcements: NSE/BSE public endpoints (announcements, results filings). Behind a `Provider` interface so sources are swappable.
  - Financial statements: BSE/NSE XBRL result filings (quarterly/annual): revenue, net profit, EBIT, equity, debt, total assets, current liabilities.
  - News: RSS feeds (company announcements from BSE/NSE + Google News RSS / ET / Moneycontrol RSS) filtered by company name/symbol.
- **Ratio formulas** (in `server/src/services/ratios.js`, unit-tested):
  - PE = Price / EPS(TTM); P/B = Price / BVPS; ROE = NetProfit / AvgEquity; ROCE = EBIT / (TotalAssets − CurrentLiabilities); Revenue growth = YoY %; Profit margin = NetProfit / Revenue.
- **Stack:** MongoDB 7 (+ Mongoose), Express/Node 20, React (Vite) + Recharts, JWT auth, `node-cron` (or BullMQ later) for refresh jobs, Pino logging, `prom-client` metrics.
- **Mongo collections:** `users`, `holdings` (userId, symbol, exchange, qty, avgPrice), `companies` (symbol, name, ISIN, sector), `financials` (symbol, period, raw statement fields, source URL, fetchedAt), `metrics` (symbol, asOf, pe, pb, roe, roce, revGrowth, margin), `news` (symbol, title, url, source, publishedAt, dedupe hash), `fetch_logs`. Financial data is shared across users (cache once per symbol), which keeps source requests low.

## Phase 0 – Requirements & Design (≈3–4 days)
- Finalize metric definitions, symbol universe (NSE/BSE master list import), and source list; check each source's terms/robots and rate limits.
- Deliverables: architecture diagram, ER/collection schemas, REST API spec (OpenAPI), wireframes (Login, Portfolio table, Add Holding form, Stock detail with metrics + news), NFRs (p95 < 500 ms for reads, 50 concurrent users).

## Phase 1 – Foundation (≈3 days)
- Scaffold monorepo, ESLint/Prettier, `.env` handling, Dockerfiles, `docker-compose.dev.yml` (mongo + api + client).
- Git workflow + GitHub Actions CI (lint, test, build).
- Express app skeleton: config, error middleware, request-id, Pino, helmet, CORS, rate limiting, `/healthz`, `/metrics`.

## Phase 2 – Backend core (≈1 week)
- Auth: register/login (bcrypt, JWT access + refresh), user-scoped routes.
- Holdings CRUD (`/api/holdings`) with symbol validation against `companies` master and Zod/Joi validation.
- Company search/autocomplete endpoint.
- Mongo indexes: `holdings(userId,symbol)`, `metrics(symbol,asOf desc)`, `news(symbol,publishedAt desc)`, unique `news.hash`, TTL on `fetch_logs`.

## Phase 3 – Data ingestion engine (≈1.5 weeks)
- `providers/` (NSE, BSE, RSS) with retries, backoff, per-host rate limiter, User-Agent, caching, and failure isolation.
- Jobs: on-add-holding (immediate fetch for new symbol), nightly financials refresh, price refresh (market hours, every N min), news refresh (every 15–30 min). Only symbols that appear in any holding are fetched.
- Ratio calculator + data-quality flags (missing fields, stale data, source URL + timestamp stored for traceability).
- News dedupe (hash of URL/title), simple relevance filter by symbol/company aliases.

## Phase 4 – Frontend (≈1 week)
- React + Vite, React Router, TanStack Query, Axios with token refresh.
- Screens: Login/Register; Portfolio dashboard (holdings table with metrics columns, sort/filter, color-coded ratios); Add/Edit Holding form with autocomplete; Stock detail (metric cards, trend charts, news feed, data source/last updated); Settings.
- Loading/error/empty states, responsive layout.

## Phase 5 – Testing (≈1 week, overlapping with 3–4)
- Unit: ratio formulas, parsers (fixtures of saved NSE/BSE responses), dedupe (Jest/Vitest).
- Integration: API with `mongodb-memory-server` + Supertest; providers mocked with nock.
- E2E: Playwright (login → add holding → see metrics/news).
- Security: OWASP checks, `npm audit`, auth/ownership tests, input validation.
- Load test (k6): baseline 10 / 25 / 50 / 100 virtual users, spike and 30-min soak; record p95/p99, error rate, Mongo ops.
- Acceptance: metrics verified against 5–10 known companies' published figures (tolerance defined in Phase 0).

## Phase 6 – Deployment (≈3–4 days)
- Production `docker-compose.yml`: nginx (TLS via Let's Encrypt/Caddy, serves React build, proxies `/api`), api, mongo (auth enabled, volume), plus monitoring stack.
- Secrets via `.env`/Docker secrets; non-root containers; healthchecks; restart policies.
- Nightly `mongodump` backup to a separate volume/object store, with a restore drill.
- CI/CD: GitHub Actions builds images → pushes to registry → SSH deploy (`docker compose pull && up -d`), with rollback to previous tag.

## Phase 7 – Monitoring & performance under varied load (≈3–4 days, then ongoing)
- **Metrics:** `prom-client` (HTTP latency histograms, request rate, error rate, event-loop lag, job success/failure, per-provider latency), `mongodb-exporter`, `node-exporter`, `cAdvisor` → **Prometheus** → **Grafana** dashboards (API RED metrics, Mongo ops/connections/slow queries, container CPU/mem, ingestion freshness).
- **Logs:** Pino JSON → Loki + Promtail (optional) for search.
- **Alerts** (Alertmanager → email/Telegram): p95 > 1 s, 5xx > 2%, ingestion job failing, data older than 24 h, disk > 80%, Mongo down.
- **Load validation post-deploy:** rerun k6 scenarios against production-like env on a schedule; compare to baseline, capture bottlenecks (Mongo indexes, N+1 queries, provider rate limits), tune (pooling, caching, pagination, Node cluster/PM2 or compose replicas behind nginx).
- Runbook: capacity thresholds and scale-up steps.

## Phase 8 – Hardening & backlog
- Price alerts / email digests, portfolio P&L, sector view, export CSV, PWA, optional BullMQ/Redis queue, optional LLM news summary/sentiment.

## Timeline (single developer)
~6–8 weeks total: P0 (0.5w) → P1 (0.5w) → P2 (1w) → P3 (1.5w) → P4 (1w) → P5 (1w, overlapping) → P6 (0.5w) → P7 (0.5w).

## Risks & mitigations
- **No clean official API / endpoint changes:** provider abstraction, saved fixtures, contract tests, alert on parse failures.
- **Rate-limiting / blocking by NSE/BSE:** shared cache per symbol, throttling, off-peak scheduling, conservative polling.
- **Financial data inaccuracy** (consolidated vs standalone, TTM, banks/NBFCs lacking ROCE): store source + period, flag, validate against known values.
- **Licensing:** use only public/official data; show source attribution; not investment advice disclaimer.

## Verification (end-to-end, after build)
1. `docker compose up` locally; register, add 5 holdings (e.g. RELIANCE, TCS, INFY, HDFCBANK, ITC) → metrics and news appear within a minute.
2. Compare computed ratios with published filings for those symbols.
3. `npm test` (unit/integration), Playwright E2E, CI green.
4. k6 runs at 10/50/100 VUs; Grafana shows latency/error/Mongo panels; alerts fire when a service is stopped deliberately.
5. Backup/restore drill succeeds.

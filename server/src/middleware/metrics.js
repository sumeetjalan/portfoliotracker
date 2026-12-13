import client from 'prom-client';

export const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

const MOUNTS = ['/api/auth', '/api/holdings', '/api/companies', '/api/stocks', '/api/settings'];

export function metricsMiddleware(req, res, next) {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    // Full route pattern (e.g. /api/holdings/:id). Requests rejected before a route matches (401s) fall back to a known
    // mount path; anything else collapses to 'unmatched' so scanners can't explode label cardinality.
    const route = req.route
      ? `${req.baseUrl}${req.route.path === '/' ? '' : req.route.path}` || '/'
      : MOUNTS.find((m) => req.originalUrl === m || req.originalUrl.startsWith(`${m}/`) || req.originalUrl.startsWith(`${m}?`)) ?? 'unmatched';
    end({ method: req.method, route, status: res.statusCode });
  });
  next();
}

// Ingestion health: lets Prometheus alert on failing providers and stale data.
export const ingestionRuns = new client.Counter({
  name: 'ingestion_runs_total',
  help: 'Provider fetch attempts',
  labelNames: ['task', 'provider', 'ok'],
  registers: [register],
});
export const ingestionDuration = new client.Histogram({
  name: 'ingestion_duration_seconds',
  help: 'Provider fetch latency',
  labelNames: ['task', 'provider'],
  buckets: [0.1, 0.5, 1, 2, 5, 10],
  registers: [register],
});
export const ingestionLastSuccess = new client.Gauge({
  name: 'ingestion_last_success_timestamp_seconds',
  help: 'Unix time of the last successful fetch per task (news|quote|financials)',
  labelNames: ['task'],
  registers: [register],
});

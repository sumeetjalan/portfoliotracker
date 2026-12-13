import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('health & metrics', () => {
  const app = createApp();

  it('GET /healthz reports degraded when DB is not connected', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(503);
    expect(res.body.db).toBe('down');
  });

  it('GET /metrics exposes prometheus text', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('http_request_duration_seconds');
  });

  it('unknown route returns 404 JSON', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
  });
});

describe('metrics labels', () => {
  it('labels nested routes with their full path and collapses unknown URLs', async () => {
    const app = createApp();
    await request(app).get('/api/holdings'); // 401, but the route still matches
    await request(app).get('/definitely/not/a/route/12345');
    const text = (await request(app).get('/metrics')).text;
    expect(text).toMatch(/http_request_duration_seconds_count\{[^}]*route="\/api\/holdings"/);
    expect(text).toMatch(/route="unmatched"/);
    expect(text).not.toContain('12345');
    expect(text).toContain('ingestion_runs_total');
  });
});

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { Company } from '../src/models/Company.js';
import { Holding } from '../src/models/Holding.js';
import { User } from '../src/models/User.js';

let mongod;
const app = createApp();

async function register(email = 'a@example.com') {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  return res.body;
}
const authed = (token) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([Company.init(), Holding.init(), User.init()]);
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Holding.deleteMany({}), Company.deleteMany({})]);
  await Company.create([
    { symbol: 'TCS', exchange: 'NSE', name: 'Tata Consultancy Services Ltd' },
    { symbol: 'INFY', exchange: 'NSE', name: 'Infosys Ltd' },
  ]);
});

describe('auth', () => {
  it('registers, rejects duplicates, logs in, refreshes', async () => {
    const reg = await register();
    expect(reg.accessToken).toBeTruthy();
    expect(reg.user.passwordHash).toBeUndefined();
    const dup = await request(app).post('/api/auth/register').send({ email: 'A@example.com', password: 'password123' });
    expect(dup.status).toBe(409);
    const login = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' });
    expect(login.status).toBe(200);
    const bad = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'wrongpass1' });
    expect(bad.status).toBe(401);
    const refreshed = await request(app).post('/api/auth/refresh').send({ refreshToken: login.body.refreshToken });
    expect(refreshed.status).toBe(200);
    const misuse = await request(app).post('/api/auth/refresh').send({ refreshToken: login.body.accessToken });
    expect(misuse.status).toBe(401);
  });

  it('validates input', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
  });

  it('rejects refresh token used as access token', async () => {
    const { refreshToken } = await register();
    const res = await request(app).get('/api/holdings').set(authed(refreshToken));
    expect(res.status).toBe(401);
  });
});

describe('holdings', () => {
  it('requires auth', async () => {
    expect((await request(app).get('/api/holdings')).status).toBe(401);
  });

  it('creates, lists, updates, deletes', async () => {
    const { accessToken } = await register();
    const h = authed(accessToken);
    const created = await request(app).post('/api/holdings').set(h).send({ symbol: 'tcs', quantity: 10, avgPrice: 3500 });
    expect(created.status).toBe(201);
    expect(created.body.symbol).toBe('TCS');
    expect(created.body.exchange).toBe('NSE');

    const dup = await request(app).post('/api/holdings').set(h).send({ symbol: 'TCS', quantity: 1, avgPrice: 1 });
    expect(dup.status).toBe(409);

    const list = await request(app).get('/api/holdings').set(h);
    expect(list.body.items).toHaveLength(1);

    const upd = await request(app).patch(`/api/holdings/${created.body._id}`).set(h).send({ quantity: 20 });
    expect(upd.body.quantity).toBe(20);

    const del = await request(app).delete(`/api/holdings/${created.body._id}`).set(h);
    expect(del.status).toBe(204);
    expect((await request(app).get('/api/holdings').set(h)).body.items).toHaveLength(0);
  });

  it('rejects unknown symbols and bad values', async () => {
    const { accessToken } = await register();
    const h = authed(accessToken);
    expect((await request(app).post('/api/holdings').set(h).send({ symbol: 'ZZZ', quantity: 1, avgPrice: 1 })).status).toBe(400);
    expect((await request(app).post('/api/holdings').set(h).send({ symbol: 'TCS', quantity: -1, avgPrice: 1 })).status).toBe(400);
  });

  it("does not expose or modify another user's holdings", async () => {
    const a = await register('a@example.com');
    const b = await register('b@example.com');
    const created = await request(app).post('/api/holdings').set(authed(a.accessToken)).send({ symbol: 'TCS', quantity: 5, avgPrice: 100 });
    const id = created.body._id;
    expect((await request(app).get('/api/holdings').set(authed(b.accessToken))).body.items).toHaveLength(0);
    expect((await request(app).patch(`/api/holdings/${id}`).set(authed(b.accessToken)).send({ quantity: 1 })).status).toBe(404);
    expect((await request(app).delete(`/api/holdings/${id}`).set(authed(b.accessToken))).status).toBe(404);
    expect((await request(app).delete('/api/holdings/not-an-id').set(authed(a.accessToken))).status).toBe(404);
  });
});

describe('company search', () => {
  it('matches by symbol or name prefix and escapes regex input', async () => {
    const { accessToken } = await register();
    const h = authed(accessToken);
    expect((await request(app).get('/api/companies/search?q=inf').set(h)).body.items[0].symbol).toBe('INFY');
    expect((await request(app).get('/api/companies/search?q=tata').set(h)).body.items[0].symbol).toBe('TCS');
    const evil = await request(app).get('/api/companies/search?q=.*').set(h);
    expect(evil.status).toBe(200);
    expect(evil.body.items).toHaveLength(0);
    expect((await request(app).get('/api/companies/search').set(h)).status).toBe(400);
  });
});

describe('data source setting', () => {
  it('defaults to sample, serves computed sample data, and blocks live until providers exist', async () => {
    const { accessToken } = await register();
    const h = authed(accessToken);
    expect((await request(app).get('/api/settings').set(h)).body).toEqual({ dataSource: 'sample', liveAvailable: false });

    expect((await request(app).get('/api/stocks/TCS/news').set(h)).status).toBe(404); // not held
    await request(app).post('/api/holdings').set(h).send({ symbol: 'TCS', quantity: 1, avgPrice: 1 });

    const m = await request(app).get('/api/stocks/metrics').set(h);
    expect(m.body.source).toBe('sample');
    expect(m.body.items[0]).toMatchObject({ symbol: 'TCS', source: 'sample' });
    expect(m.body.items[0].pe).toBeGreaterThan(0);

    const detail = await request(app).get('/api/stocks/tcs/metrics').set(h);
    expect(detail.body.financials).toHaveLength(2);
    const news = await request(app).get('/api/stocks/tcs/news').set(h);
    expect(news.body.items[0].title).toMatch(/^\[Sample\]/);

    const live = await request(app).patch('/api/settings').set(h).send({ dataSource: 'live' });
    expect(live.status).toBe(409);
    expect((await request(app).patch('/api/settings').set(h).send({ dataSource: 'bogus' })).status).toBe(400);
  });

  it('live mode reads the shared database, not sample data', async () => {
    const { providers } = await import('../src/providers/index.js');
    providers.quoteProvider = { name: 'q' };
    providers.financialsProvider = { name: 'f' };
    try {
      const { accessToken } = await register();
      const h = authed(accessToken);
      await request(app).post('/api/holdings').set(h).send({ symbol: 'TCS', quantity: 1, avgPrice: 1 });
      expect((await request(app).patch('/api/settings').set(h).send({ dataSource: 'live' })).body.dataSource).toBe('live');
      const m = await request(app).get('/api/stocks/metrics').set(h);
      expect(m.body).toEqual({ source: 'live', items: [] });
      expect((await request(app).get('/api/stocks/TCS/news').set(h)).body).toEqual({ source: 'live', items: [] });
    } finally {
      providers.quoteProvider = null;
      providers.financialsProvider = null;
    }
  });

  it('isolates data source per user', async () => {
    const { providers } = await import('../src/providers/index.js');
    providers.quoteProvider = { name: 'q' };
    providers.financialsProvider = { name: 'f' };
    try {
      const a = await register('a@example.com');
      const b = await register('b@example.com');
      await request(app).patch('/api/settings').set(authed(a.accessToken)).send({ dataSource: 'live' });
      expect((await request(app).get('/api/settings').set(authed(b.accessToken))).body.dataSource).toBe('sample');
    } finally {
      providers.quoteProvider = null;
      providers.financialsProvider = null;
    }
  });
});

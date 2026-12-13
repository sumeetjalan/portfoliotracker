import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Company } from '../src/models/Company.js';
import { News } from '../src/models/News.js';
import { Metric } from '../src/models/Metric.js';
import { Financial } from '../src/models/Financial.js';
import { FetchLog } from '../src/models/FetchLog.js';
import { refreshNews, refreshMetrics } from '../src/services/ingestion.js';

let mongod;
beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([News.init(), Financial.init()]);
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});
beforeEach(async () => {
  await Promise.all([Company, News, Metric, Financial, FetchLog].map((m) => m.deleteMany({})));
  await Company.create({ symbol: 'INFY', exchange: 'NSE', name: 'Infosys Ltd' });
});

const item = (n) => ({ title: `t${n}`, url: `https://x/${n}`, source: 's', publishedAt: new Date(), hash: `h${n}` });

describe('ingestion', () => {
  it('stores news and de-duplicates on repeat runs', async () => {
    const provider = { name: 'fake', getNews: async () => [item(1), item(2)] };
    expect(await refreshNews('INFY', provider)).toBe(2);
    expect(await refreshNews('INFY', provider)).toBe(0);
    expect(await News.countDocuments()).toBe(2);
  });

  it('isolates provider failures and logs them', async () => {
    const provider = { name: 'broken', getNews: async () => { throw new Error('boom'); } };
    expect(await refreshNews('INFY', provider)).toBe(0);
    const log = await FetchLog.findOne({ ok: false });
    expect(log.error).toBe('boom');
  });

  it('persists financials and computes a metric snapshot', async () => {
    const financialsProvider = {
      name: 'fake-fin',
      getFinancials: async () => [
        { periodType: 'annual', period: '2025-03', revenue: 1200, netProfit: 150, ebit: 200, totalEquity: 1000, totalAssets: 2000, currentLiabilities: 500, sharesOutstanding: 100 },
        { periodType: 'annual', period: '2024-03', revenue: 1000, netProfit: 100, ebit: 160, totalEquity: 800, totalAssets: 1800, currentLiabilities: 450, sharesOutstanding: 100 },
      ],
    };
    const quoteProvider = { name: 'fake-q', getQuote: async () => ({ price: 30 }) };
    const m = await refreshMetrics('INFY', { quoteProvider, financialsProvider });
    expect(m.pe).toBe(20);
    expect(m.roce).toBe(13.33);
    expect(await Financial.countDocuments()).toBe(2);
    await refreshMetrics('INFY', { quoteProvider, financialsProvider }); // idempotent upsert
    expect(await Financial.countDocuments()).toBe(2);
  });

  it('still produces a flagged snapshot when the quote provider fails', async () => {
    const financialsProvider = { name: 'f', getFinancials: async () => [{ periodType: 'annual', period: '2025-03', revenue: 10, netProfit: 1, totalEquity: 5, sharesOutstanding: 1 }] };
    const quoteProvider = { name: 'q', getQuote: async () => { throw new Error('down'); } };
    const m = await refreshMetrics('INFY', { quoteProvider, financialsProvider });
    expect(m.pe).toBeNull();
    expect(m.flags).toContain('no_price');
  });
});

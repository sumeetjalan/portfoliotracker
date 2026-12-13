import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createMoneycontrolProvider, extractNextData, mapFinancials, mapQuote, parsePeriod, pickCompany } from '../src/providers/moneycontrol.js';
import { Company } from '../src/models/Company.js';
import { Financial } from '../src/models/Financial.js';
import { Metric } from '../src/models/Metric.js';
import { FetchLog } from '../src/models/FetchLog.js';
import { refreshMetrics } from '../src/services/ingestion.js';

// Fixtures are trimmed copies of real Moneycontrol responses (Infosys), captured 2026-12-13.
const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const suggest = JSON.parse(fx('mc-suggest.json'));
const pageHtml = fx('mc-profit-loss.html');

function fakeFetch({ page = pageHtml, sugg = JSON.stringify(suggest) } = {}) {
  const urls = [];
  const fetchText = async (url) => {
    urls.push(url);
    if (url.includes('autosuggestion_solr')) return typeof sugg === 'function' ? sugg() : sugg;
    return typeof page === 'function' ? page() : page;
  };
  return { fetchText, urls };
}

describe('moneycontrol parsing', () => {
  it('matches the exact ticker, not substrings or other companies', () => {
    expect(pickCompany(suggest, 'infy')).toMatchObject({ slug: 'infosys', id: 'IT', isin: 'INE009A01021' });
    expect(pickCompany(suggest, '531924')).toMatchObject({ id: 'AI42' }); // BSE code of another company; id comes from the page URL, not sc_id
    expect(pickCompany(suggest, 'INFO')).toBeNull();
    expect(pickCompany([], 'INFY')).toBeNull();
    expect(pickCompany(null, 'INFY')).toBeNull();
  });

  it('rejects suggestion links that are off-site or have unsafe path parts', () => {
    const bad = (link) => [{ link_src: link, pdt_dis_nm: 'X&nbsp;<span>INE000000000, EVIL, 1</span>' }];
    expect(pickCompany(bad('https://evil.example/india/stockpricequote/a/b/IT'), 'EVIL')).toBeNull();
    expect(pickCompany(bad('https://www.moneycontrol.com/india/stockpricequote/a/../../x/IT'), 'EVIL')).toBeNull();
    expect(pickCompany(bad('https://www.moneycontrol.com/india/stockpricequote/a/b%2Fc/IT'), 'EVIL')).toBeNull();
  });

  it('parses period labels', () => {
    expect(parsePeriod('Mar 2026')).toBe('2026-03');
    expect(parsePeriod('FY26')).toBeNull();
  });

  it('extracts price, shares (crore), annual P&L and approximate equity from the real page', () => {
    const data = extractNextData(pageHtml);
    const q = mapQuote(data);
    expect(q.price).toBe(1204);
    expect(q.sharesOutstanding).toBeCloseTo(405.857, 2); // 488,652 cr market cap / 1204
    const docs = mapFinancials(data, 'https://example/url');
    expect(docs.map((d) => d.period)).toEqual(['2026-03', '2025-03', '2024-03', '2023-03', '2022-03']);
    expect(docs[0]).toMatchObject({ periodType: 'annual', revenue: 178650, ebit: 40411, netProfit: 29474, scope: 'Consolidated' });
    expect(docs[0].totalEquity).toBeCloseTo(244.13 * 405.857, 0);
    expect(docs[0].approximations).toEqual(['totalEquity']);
    expect(docs[1].totalEquity).toBeUndefined();
  });

  it('fails clearly when the page layout is not as expected', () => {
    expect(() => extractNextData('<html>blocked</html>')).toThrow(/__NEXT_DATA__/);
    expect(() => mapFinancials({ performance: {} })).toThrow(/annual P&L/);
    expect(() => mapQuote({})).toThrow(/price/);
  });
});

describe('moneycontrol provider', () => {
  it('looks up the symbol once and fetches the page once for quote + financials', async () => {
    const { fetchText, urls } = fakeFetch();
    const p = createMoneycontrolProvider({ fetchText });
    await p.getQuote({ symbol: 'INFY' });
    await p.getFinancials({ symbol: 'INFY' });
    expect(urls).toHaveLength(2);
    expect(urls[1]).toBe('https://www.moneycontrol.com/financials/infosys/profit-lossVI/IT');
  });

  it('refetches after the cache expires', async () => {
    const { fetchText, urls } = fakeFetch();
    let t = 0;
    const p = createMoneycontrolProvider({ fetchText, now: () => t });
    await p.getQuote({ symbol: 'INFY' });
    t = 6 * 60_000;
    await p.getQuote({ symbol: 'INFY' });
    expect(urls.filter((u) => u.includes('profit-lossVI'))).toHaveLength(2);
    expect(urls.filter((u) => u.includes('autosuggestion'))).toHaveLength(1);
  });

  it('reports unknown symbols and non-JSON lookups', async () => {
    await expect(createMoneycontrolProvider({ fetchText: fakeFetch().fetchText }).getQuote({ symbol: 'NOPE' })).rejects.toThrow(/no match/);
    await expect(createMoneycontrolProvider({ fetchText: fakeFetch({ sugg: '<html>blocked</html>' }).fetchText }).getQuote({ symbol: 'INFY' })).rejects.toThrow(/non-JSON/);
  });
});

describe('moneycontrol -> metrics end to end', () => {
  let mongod;
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Financial.init();
  }, 120_000);
  afterAll(async () => {
    await mongoose.disconnect();
    await mongod?.stop();
  });
  beforeEach(async () => {
    await Promise.all([Company, Financial, Metric, FetchLog].map((m) => m.deleteMany({})));
    await Company.create({ symbol: 'INFY', exchange: 'NSE', name: 'Infosys Ltd' });
  });

  it('computes ratios from the real captured data; ROCE stays unavailable', async () => {
    const p = createMoneycontrolProvider({ fetchText: fakeFetch().fetchText });
    const m = await refreshMetrics('INFY', { quoteProvider: p, financialsProvider: p });
    expect(m.pe).toBeCloseTo(16.58, 1); // 488,652 / 29,474 (latest annual profit)
    expect(m.pb).toBeCloseTo(4.93, 1); // 1204 / BVPS 244.13
    expect(m.roe).toBeCloseTo(29.75, 1);
    expect(m.revGrowth).toBeCloseTo(9.61, 1); // (178650-162990)/162990
    expect(m.margin).toBeCloseTo(16.5, 1);
    expect(m.roce).toBeNull();
    expect(m.flags).toEqual(expect.arrayContaining(['roce_unavailable', 'equity_from_bvps', 'ttm_uses_annual']));
    expect(await Financial.countDocuments()).toBe(5);
    const stored = await Financial.findOne({ period: '2026-03' });
    expect(stored.approximations).toEqual(['totalEquity']);
  });

  it('logs failures and yields a flagged snapshot when the site is unavailable', async () => {
    const p = createMoneycontrolProvider({ fetchText: async () => { throw new Error('HTTP 403 from www.moneycontrol.com'); } });
    const m = await refreshMetrics('INFY', { quoteProvider: p, financialsProvider: p });
    expect(m.flags).toContain('no_financials');
    expect(await FetchLog.countDocuments({ ok: false })).toBe(2);
  });
});

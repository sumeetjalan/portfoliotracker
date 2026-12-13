// Illustrative SAMPLE data (not real filings or prices). Amounts in INR crore, shares in crore.
// Served from memory per user preference; never written to the shared Mongo collections.
import { computeMetrics } from '../services/ratios.js';

const st = (period, revenue, netProfit, ebit, totalEquity, totalAssets, currentLiabilities, sharesOutstanding) => ({
  periodType: 'annual', period, revenue, netProfit, ebit, totalEquity, totalAssets, currentLiabilities, sharesOutstanding, sourceUrl: 'sample',
});

const DATA = {
  RELIANCE: { price: 1420, fin: [st('2025-03', 960000, 79000, 142000, 930000, 1950000, 420000, 676), st('2024-03', 900000, 73000, 135000, 880000, 1800000, 390000, 676)] },
  TCS: { price: 3850, fin: [st('2025-03', 255000, 48000, 64000, 94000, 140000, 52000, 362), st('2024-03', 240000, 45500, 60500, 90000, 135000, 49000, 362)] },
  INFY: { price: 1580, fin: [st('2025-03', 162000, 26500, 34000, 95000, 145000, 41000, 414), st('2024-03', 153000, 24000, 31500, 90000, 138000, 39000, 414)] },
  HDFCBANK: { price: 1750, fin: [st('2025-03', 410000, 67000, 105000, 430000, 3900000, 2500000, 765), st('2024-03', 370000, 62000, 96000, 390000, 3600000, 2300000, 765)] },
  ITC: { price: 430, fin: [st('2025-03', 75000, 20500, 26500, 70000, 90000, 20000, 1250), st('2024-03', 70000, 19500, 25000, 66000, 85000, 18500, 1250)] },
};

const HEADLINES = [
  '{n} reports steady quarterly performance, management reiterates outlook',
  'Analysts keep a cautious view on {n} amid sector headwinds',
  '{n} announces board meeting to consider dividend',
];

export const hasSample = (symbol) => symbol in DATA;

export function sampleMetric(symbol) {
  const d = DATA[symbol];
  if (!d) return null;
  return { symbol, asOf: new Date(), price: d.price, source: 'sample', ...computeMetrics({ price: d.price, annuals: d.fin }) };
}

export const sampleFinancials = (symbol) => (DATA[symbol]?.fin ?? []).map((f) => ({ ...f, symbol }));

export function sampleNews(symbol, name) {
  if (!DATA[symbol]) return [];
  const label = name.replace(/\b(ltd|limited)\b\.?/gi, '').trim();
  return HEADLINES.map((h, i) => ({
    symbol,
    title: `[Sample] ${h.replace('{n}', label)}`,
    url: 'https://example.com/sample',
    source: 'Sample data',
    publishedAt: new Date(Date.now() - (i + 1) * 36e5 * 5),
    hash: `sample-${symbol}-${i}`,
  }));
}

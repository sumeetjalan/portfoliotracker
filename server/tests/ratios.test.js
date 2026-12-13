import { describe, it, expect } from 'vitest';
import { computeMetrics } from '../src/services/ratios.js';

const cur = { period: '2025-03', revenue: 1200, netProfit: 150, ebit: 200, totalEquity: 1000, totalAssets: 2000, currentLiabilities: 500, sharesOutstanding: 100 };
const prev = { period: '2024-03', revenue: 1000, netProfit: 100, ebit: 160, totalEquity: 800, totalAssets: 1800, currentLiabilities: 450, sharesOutstanding: 100 };

describe('computeMetrics', () => {
  it('computes all ratios from annual statements', () => {
    const m = computeMetrics({ price: 30, annuals: [prev, cur] }); // order-independent
    expect(m.pe).toBe(20); // 30*100 / 150
    expect(m.pb).toBe(3); // 3000 / 1000
    expect(m.roe).toBe(16.67); // 150 / avg(1000, 800)
    expect(m.roce).toBe(13.33); // 200 / (2000-500)
    expect(m.revGrowth).toBe(20);
    expect(m.margin).toBe(12.5);
    expect(m.flags).toContain('ttm_uses_annual');
  });

  it('uses the latest four quarters for TTM earnings', () => {
    const q = ['2025-06', '2025-09', '2025-12', '2026-03'].map((period) => ({ period, netProfit: 50 }));
    const m = computeMetrics({ price: 30, annuals: [cur, prev], quarters: [...q, { period: '2024-12', netProfit: 999 }] });
    expect(m.pe).toBe(15); // 3000 / 200
    expect(m.flags).not.toContain('ttm_uses_annual');
  });

  it('flags missing price, prior year and non-positive earnings instead of inventing numbers', () => {
    const noPrice = computeMetrics({ annuals: [cur] });
    expect(noPrice.pe).toBeNull();
    expect(noPrice.flags).toEqual(expect.arrayContaining(['no_price', 'growth_unavailable', 'roe_uses_closing_equity']));
    expect(noPrice.roe).toBe(15); // closing equity fallback

    const loss = computeMetrics({ price: 30, annuals: [{ ...cur, netProfit: -10 }, prev] });
    expect(loss.pe).toBeNull();
    expect(loss.flags).toContain('pe_not_meaningful');
  });

  it('handles no data', () => {
    expect(computeMetrics({ price: 10 }).flags).toEqual(['no_financials']);
  });
});

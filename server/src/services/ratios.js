// Pure ratio calculations. Percent values are returned as percentages (e.g. 18.5 = 18.5%).
// Statement fields: revenue, netProfit, ebit, totalEquity, totalAssets, currentLiabilities, sharesOutstanding.
const round = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : null);
const byPeriodDesc = (a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : 0);

export function ttmNetProfit(annuals, quarters) {
  const q = [...quarters].sort(byPeriodDesc);
  if (q.length >= 4) return q.slice(0, 4).reduce((s, x) => s + x.netProfit, 0);
  return annuals[0]?.netProfit ?? null;
}

/**
 * @param {{price:number, annuals:object[], quarters?:object[]}} input
 * @returns {{pe,pb,roe,roce,revGrowth,margin,flags:string[]}}
 */
export function computeMetrics({ price, annuals = [], quarters = [] }) {
  const a = [...annuals].sort(byPeriodDesc);
  const q4 = [...quarters].sort(byPeriodDesc).slice(0, 4);
  let cur = a[0];
  const flags = [];
  if (!cur && q4.length === 4) {
    // Quarterly-only sources (e.g. NSE results feed): derive a trailing-twelve-month view; no balance sheet.
    const sum = (k) => (q4.every((x) => x[k] != null) ? q4.reduce((t, x) => t + x[k], 0) : undefined);
    cur = { period: q4[0].period, revenue: sum('revenue'), netProfit: sum('netProfit'), ebit: sum('ebit'), sharesOutstanding: q4[0].sharesOutstanding };
    flags.push('derived_from_quarters');
  }
  const prev = a[1];
  const out = { pe: null, pb: null, roe: null, roce: null, revGrowth: null, margin: null };

  if (!cur) return { ...out, flags: ['no_financials'] };
  if (!(price > 0)) flags.push('no_price');

  const shares = cur.sharesOutstanding;
  if (!(shares > 0)) flags.push('no_shares');

  const ttm = ttmNetProfit(a, quarters);
  if (price > 0 && shares > 0) {
    if (ttm > 0) out.pe = round((price * shares) / ttm);
    else flags.push('pe_not_meaningful');
    if (cur.totalEquity > 0) out.pb = round((price * shares) / cur.totalEquity);
    else flags.push(cur.totalEquity == null ? 'no_balance_sheet' : 'pb_not_meaningful');
  }

  if (cur.approximations?.includes('totalEquity')) flags.push('equity_from_bvps');
  if (cur.netProfit != null && cur.totalEquity > 0) {
    const equity = prev?.totalEquity > 0 ? (cur.totalEquity + prev.totalEquity) / 2 : cur.totalEquity;
    out.roe = round((cur.netProfit / equity) * 100);
    if (!prev) flags.push('roe_uses_closing_equity');
  }

  const capital = cur.totalAssets - cur.currentLiabilities; // NaN when balance sheet is missing
  if (cur.ebit != null && capital > 0) out.roce = round((cur.ebit / capital) * 100);
  else flags.push('roce_unavailable');

  if (prev?.revenue > 0 && cur.revenue != null) out.revGrowth = round(((cur.revenue - prev.revenue) / prev.revenue) * 100);
  else flags.push('growth_unavailable');

  if (cur.revenue > 0 && cur.netProfit != null) out.margin = round((cur.netProfit / cur.revenue) * 100);

  if (ttm != null && quarters.length < 4) flags.push('ttm_uses_annual');
  return { ...out, flags };
}

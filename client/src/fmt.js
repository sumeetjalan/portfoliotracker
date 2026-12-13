export const num = (v, d = 2) => (v == null ? '–' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }));
export const pct = (v) => (v == null ? '–' : `${num(v)}%`);
export const FLAG_TEXT = {
  no_price: 'No current price', no_financials: 'No financial statements', no_shares: 'Share count missing',
  pe_not_meaningful: 'PE not meaningful (non-positive earnings)', pb_not_meaningful: 'P/B not meaningful',
  roe_uses_closing_equity: 'ROE uses closing equity (no prior year)', roce_unavailable: 'ROCE unavailable',
  growth_unavailable: 'Growth needs two years of data', ttm_uses_annual: 'Earnings based on latest annual figures',
};

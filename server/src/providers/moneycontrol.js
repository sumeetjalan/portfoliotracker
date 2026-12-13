// Moneycontrol provider: price, market cap, book value and annual consolidated P&L, from one public page.
//
// Third-party aggregator, NOT an official exchange source. There is no public API. Notes for the operator:
//  - Only two paths are used, neither disallowed by robots.txt as read on 2026-12-13:
//      /mccode/common/autosuggestion_solr.php   (symbol -> page slug)
//      /financials/<slug>/profit-lossVI/<id>    (price block + annual P&L in the page's __NEXT_DATA__ JSON)
//    The balance-sheet and ratio pages load their data via /techmvc/mc_apis/, which robots.txt disallows, so they
//    are deliberately NOT used. Without a balance sheet, ROCE is unavailable and equity is approximated from BVPS.
//  - Moneycontrol's terms of use could not be fetched when this was written (HTTP 503). Review them before relying
//    on this. Requests are paced (2s/host), cached for 5 minutes and sent with an honest User-Agent.
//  - Responses are untrusted input: values are parsed defensively and URL parts are validated before use.
import { fetchText as defaultFetchText } from '../utils/http.js';

const BASE = 'https://www.moneycontrol.com';
const SUGGEST_PREFIX = `${BASE}/india/stockpricequote/`;
const TTL_MS = 5 * 60_000;
const FETCH_OPTS = { minGapMs: 2000, retries: 1 };

const toNum = (v) => {
  if (v == null || v === '' || v === '-') return undefined;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
};

/** "Mar 2026" -> "2026-03" */
const MONTHS = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
export function parsePeriod(label) {
  const m = /^([A-Za-z]{3}) (\d{4})$/.exec(String(label ?? '').trim());
  const mon = m && MONTHS[m[1].toLowerCase()];
  return mon ? `${m[2]}-${mon}` : null;
}

/** Picks the autosuggest entry whose "ISIN, NSE symbol, BSE code" list contains the ticker exactly. */
export function pickCompany(suggestions, symbol) {
  const want = symbol.toUpperCase();
  for (const s of Array.isArray(suggestions) ? suggestions : []) {
    const ids = String(s?.pdt_dis_nm ?? '').replace(/&nbsp;/g, ' ').replace(/<[^>]*>/g, ' ').split(/[\s,]+/).map((x) => x.toUpperCase());
    const link = String(s?.link_src ?? '');
    const parts = link.slice(SUGGEST_PREFIX.length).split('/'); // sector/slug/id
    if (!ids.includes(want) || !link.startsWith(SUGGEST_PREFIX) || parts.length !== 3) continue;
    const [, slug, id] = parts;
    if (/^[a-z0-9-]+$/.test(slug) && /^[A-Za-z0-9]+$/.test(id)) return { slug, id, isin: ids.find((x) => /^INE[0-9A-Z]{9}$/.test(x)) };
  }
  return null;
}

export function extractNextData(html) {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('Moneycontrol page has no __NEXT_DATA__ (layout changed or blocked)');
  const data = JSON.parse(m[1])?.props?.pageProps?.data;
  if (!data) throw new Error('Moneycontrol __NEXT_DATA__ missing props.pageProps.data');
  return data;
}

export function mapQuote(data) {
  const price = toNum(data?.stockOtherInfo?.priceInfo?.currentPrice);
  if (!(price > 0)) throw new Error('Moneycontrol: current price missing');
  const mcap = toNum(data?.stockOtherInfo?.statistics?.marketCap); // INR crore
  return { price, sharesOutstanding: mcap > 0 ? mcap / price : undefined }; // shares in crore
}

export function mapFinancials(data, sourceUrl) {
  const perf = data?.performance;
  const header = perf?.header;
  const annual = perf?.list?.find((l) => l?.l1_heading === 'Annual')?.l1_list;
  if (!Array.isArray(header) || !Array.isArray(annual)) throw new Error('Moneycontrol: annual P&L missing');
  const row = (name) => annual.find((r) => r?.l2_heading === name)?.l2_list?.map((c) => toNum(c?.value));
  const sales = row('Sales');
  const ebit = row('EBIT');
  const profit = row('Net Profit');
  if (!sales || !profit) throw new Error('Moneycontrol: Sales/Net Profit rows missing');

  const { sharesOutstanding } = mapQuote(data);
  const bvps = toNum(data?.stockOtherInfo?.statistics?.bvps);
  const docs = header
    .map((label, i) => ({ period: parsePeriod(label), revenue: sales[i], netProfit: profit[i], ebit: ebit?.[i] }))
    .filter((d) => d.period && d.revenue != null && d.netProfit != null)
    .map((d) => ({ ...d, periodType: 'annual', sharesOutstanding, sourceUrl, scope: perf.type }));
  // Latest year only: approximate equity as BVPS x shares (no balance sheet available from allowed pages).
  if (docs[0] && bvps > 0 && sharesOutstanding > 0) {
    docs[0].totalEquity = bvps * sharesOutstanding;
    docs[0].approximations = ['totalEquity'];
  }
  return docs;
}

export function createMoneycontrolProvider({ fetchText = defaultFetchText, now = () => Date.now() } = {}) {
  const idCache = new Map(); // symbol -> { slug, id }
  const pageCache = new Map(); // symbol -> { at, data, url }

  async function resolve(symbol) {
    if (idCache.has(symbol)) return idCache.get(symbol);
    const url = `${BASE}/mccode/common/autosuggestion_solr.php?classic=true&query=${encodeURIComponent(symbol)}&type=1&format=json`;
    let suggestions;
    try {
      suggestions = JSON.parse(await fetchText(url, FETCH_OPTS));
    } catch {
      throw new Error('Moneycontrol symbol lookup failed or returned non-JSON');
    }
    const found = pickCompany(suggestions, symbol);
    if (!found) throw new Error(`Moneycontrol: no match for symbol ${symbol}`);
    idCache.set(symbol, found);
    return found;
  }

  async function page(symbol) {
    const hit = pageCache.get(symbol);
    if (hit && now() - hit.at < TTL_MS) return hit;
    const { slug, id } = await resolve(symbol);
    const url = `${BASE}/financials/${slug}/profit-lossVI/${id}`;
    const entry = { at: now(), url, data: extractNextData(await fetchText(url, FETCH_OPTS)) };
    pageCache.set(symbol, entry);
    return entry;
  }

  return {
    name: 'moneycontrol',
    async getQuote({ symbol }) {
      return mapQuote((await page(symbol)).data);
    },
    async getFinancials({ symbol }) {
      const { data, url } = await page(symbol);
      return mapFinancials(data, url);
    },
  };
}

export const moneycontrolProvider = createMoneycontrolProvider();

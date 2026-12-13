import { Company } from '../models/Company.js';
import { Holding } from '../models/Holding.js';
import { News } from '../models/News.js';
import { Financial } from '../models/Financial.js';
import { Metric } from '../models/Metric.js';
import { FetchLog } from '../models/FetchLog.js';
import { computeMetrics } from './ratios.js';
import { logger } from '../utils/logger.js';
import { ingestionRuns, ingestionDuration, ingestionLastSuccess } from '../middleware/metrics.js';

async function logged(job, symbol, provider, fn) {
  const start = Date.now();
  try {
    const result = await fn();
    const ms = Date.now() - start;
    ingestionRuns.inc({ task: job, provider, ok: 'true' });
    ingestionDuration.observe({ task: job, provider }, ms / 1000);
    ingestionLastSuccess.set({ task: job }, Date.now() / 1000);
    await FetchLog.create({ job, symbol, provider, ok: true, durationMs: ms });
    return result;
  } catch (err) {
    ingestionRuns.inc({ task: job, provider, ok: 'false' });
    logger.warn({ job, symbol, provider, err: err.message }, 'ingestion failed');
    await FetchLog.create({ job, symbol, provider, ok: false, error: err.message, durationMs: Date.now() - start });
    return null; // isolate failures per symbol/provider
  }
}

export async function trackedSymbols() {
  return Holding.distinct('symbol');
}

export async function refreshNews(symbol, provider) {
  const company = await Company.findOne({ symbol }).lean();
  if (!company) return 0;
  const items = await logged('news', symbol, provider.name, () => provider.getNews({ symbol, name: company.name }));
  if (!items?.length) return 0;
  const res = await News.bulkWrite(
    items.map((n) => ({ updateOne: { filter: { symbol, hash: n.hash }, update: { $setOnInsert: { ...n, symbol } }, upsert: true } })),
    { ordered: false }
  );
  return res.upsertedCount;
}

/**
 * Providers: { quoteProvider: {name,getQuote({symbol,exchange})->{price}},
 *              financialsProvider: {name,getFinancials({symbol,exchange})->[statement docs]} }
 */
export async function refreshMetrics(symbol, { quoteProvider, financialsProvider }) {
  const company = await Company.findOne({ symbol }).lean();
  if (!company) return null;
  const { exchange } = company;

  const quote = await logged('quote', symbol, quoteProvider.name, () => quoteProvider.getQuote({ symbol, exchange }));
  const statements = await logged('financials', symbol, financialsProvider.name, () => financialsProvider.getFinancials({ symbol, exchange }));
  if (statements?.length) {
    await Financial.bulkWrite(
      statements.map((raw) => {
        // Some feeds omit share count; fall back to the quote's current figure (an approximation for older periods).
        const s = { sharesOutstanding: quote?.sharesOutstanding, ...raw };
        return { updateOne: { filter: { symbol, periodType: s.periodType, period: s.period }, update: { $set: { ...s, symbol, fetchedAt: new Date() } }, upsert: true } };
      })
    );
  }

  const docs = await Financial.find({ symbol }).lean();
  const result = computeMetrics({
    price: quote?.price,
    annuals: docs.filter((d) => d.periodType === 'annual'),
    quarters: docs.filter((d) => d.periodType === 'quarterly'),
  });
  return Metric.create({ symbol, asOf: new Date(), price: quote?.price, ...result });
}

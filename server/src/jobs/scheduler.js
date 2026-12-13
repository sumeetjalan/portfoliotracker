import cron from 'node-cron';
import { trackedSymbols, refreshNews, refreshMetrics } from '../services/ingestion.js';
import { rssNewsProvider } from '../providers/rssNews.js';
import { providers } from '../providers/index.js';
import { logger } from '../utils/logger.js';

async function forEachSymbol(name, fn) {
  const symbols = await trackedSymbols();
  logger.info({ job: name, count: symbols.length }, 'job started');
  for (const s of symbols) {
    try { await fn(s); } catch (err) { logger.error({ job: name, symbol: s, err }, 'job item failed'); }
  }
}

export function startScheduler() {
  cron.schedule('*/30 * * * *', () => forEachSymbol('news', (s) => refreshNews(s, rssNewsProvider)));
  if (providers.quoteProvider && providers.financialsProvider) {
    cron.schedule('30 2 * * *', () => forEachSymbol('metrics', (s) => refreshMetrics(s, providers)));
  } else {
    logger.warn('No quote/financials provider configured; metrics job disabled');
  }
}

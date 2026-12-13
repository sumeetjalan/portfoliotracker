// Registry for market-data providers, enabled via LIVE_DATA_PROVIDER (LIVE_DATA_PROVIDER=moneycontrol).
// Interface:
//   quoteProvider.getQuote({symbol, exchange}) -> { price, sharesOutstanding? (crore) }
//   financialsProvider.getFinancials({symbol, exchange}) -> [{ periodType, period, revenue, netProfit, ebit,
//       totalEquity?, totalAssets?, currentLiabilities?, sharesOutstanding?, sourceUrl }]   (amounts in INR crore)
import { moneycontrolProvider } from './moneycontrol.js';

export const providers = { quoteProvider: null, financialsProvider: null };

if ((process.env.LIVE_DATA_PROVIDER || '').toLowerCase() === 'moneycontrol') {
  providers.quoteProvider = moneycontrolProvider;
  providers.financialsProvider = moneycontrolProvider;
}

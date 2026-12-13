import { Router } from 'express';
import { Holding } from '../models/Holding.js';
import { Company } from '../models/Company.js';
import { Metric } from '../models/Metric.js';
import { News } from '../models/News.js';
import { Financial } from '../models/Financial.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../utils/httpError.js';
import { sampleMetric, sampleFinancials, sampleNews } from '../providers/sample.js';

const router = Router();
router.use(requireAuth);

const sourceOf = async (userId) => (await User.findById(userId).select('dataSource'))?.dataSource ?? 'sample';

// Only symbols the caller holds are readable, so the shared cache can't be used to probe arbitrary symbols.
async function assertHeld(req) {
  const symbol = req.params.symbol.toUpperCase();
  if (!(await Holding.exists({ userId: req.userId, symbol }))) throw new HttpError(404, 'Stock not in your portfolio');
  return symbol;
}

// Latest metric snapshot for every holding (portfolio dashboard)
router.get('/metrics', async (req, res) => {
  const [source, symbols] = await Promise.all([sourceOf(req.userId), Holding.distinct('symbol', { userId: req.userId })]);
  if (source === 'sample') {
    return res.json({ source, items: symbols.map(sampleMetric).filter(Boolean) });
  }
  const items = await Metric.aggregate([
    { $match: { symbol: { $in: symbols } } },
    { $sort: { asOf: -1 } },
    { $group: { _id: '$symbol', doc: { $first: '$$ROOT' } } },
    { $replaceRoot: { newRoot: '$doc' } },
  ]);
  res.json({ source, items });
});

router.get('/:symbol/metrics', async (req, res) => {
  const symbol = await assertHeld(req);
  if ((await sourceOf(req.userId)) === 'sample') {
    const latest = sampleMetric(symbol);
    return res.json({ source: 'sample', latest, history: latest ? [latest] : [], financials: sampleFinancials(symbol) });
  }
  const [history, financials] = await Promise.all([
    Metric.find({ symbol }).sort({ asOf: -1 }).limit(90).lean(),
    Financial.find({ symbol }).sort({ period: -1 }).limit(12).lean(),
  ]);
  res.json({ source: 'live', latest: history[0] ?? null, history, financials });
});

router.get('/:symbol/news', async (req, res) => {
  const symbol = await assertHeld(req);
  if ((await sourceOf(req.userId)) === 'sample') {
    const company = await Company.findOne({ symbol }).lean();
    return res.json({ source: 'sample', items: sampleNews(symbol, company?.name ?? symbol) });
  }
  res.json({ source: 'live', items: await News.find({ symbol }).sort({ publishedAt: -1 }).limit(30).lean() });
});

export default router;

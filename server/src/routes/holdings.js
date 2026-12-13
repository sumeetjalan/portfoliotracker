import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Holding } from '../models/Holding.js';
import { Company } from '../models/Company.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { config } from '../config/index.js';
import { refreshNews, refreshMetrics } from '../services/ingestion.js';
import { rssNewsProvider } from '../providers/rssNews.js';
import { providers } from '../providers/index.js';

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  symbol: z.string().min(1).max(20).transform((s) => s.trim().toUpperCase()),
  exchange: z.enum(['NSE', 'BSE']).default('NSE'),
  quantity: z.number().positive(),
  avgPrice: z.number().min(0),
});
const updateSchema = z.object({ quantity: z.number().positive().optional(), avgPrice: z.number().min(0).optional() })
  .refine((v) => Object.keys(v).length > 0, 'Provide quantity or avgPrice');

function requireValidId(req, res, next) {
  next(mongoose.isValidObjectId(req.params.id) ? undefined : new HttpError(404, 'Holding not found'));
}

router.get('/', async (req, res) => {
  const items = await Holding.find({ userId: req.userId }).sort({ symbol: 1 }).lean();
  res.json({ items });
});

router.post('/', validate(createSchema), async (req, res) => {
  const { symbol, exchange } = req.body;
  if (!(await Company.exists({ symbol, exchange }))) throw new HttpError(400, `Unknown symbol ${symbol} on ${exchange}`);
  try {
    const holding = await Holding.create({ ...req.body, userId: req.userId });
    // Warm the shared cache for a new symbol; never blocks or fails the request.
    if (config.env !== 'test') {
      refreshNews(symbol, rssNewsProvider).catch(() => {});
      if (providers.quoteProvider && providers.financialsProvider) refreshMetrics(symbol, providers).catch(() => {});
    }
    res.status(201).json(holding);
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'Holding already exists for this symbol');
    throw err;
  }
});

router.patch('/:id', requireValidId, validate(updateSchema), async (req, res) => {
  const holding = await Holding.findOneAndUpdate({ _id: req.params.id, userId: req.userId }, req.body, { returnDocument: 'after' });
  if (!holding) throw new HttpError(404, 'Holding not found');
  res.json(holding);
});

router.delete('/:id', requireValidId, async (req, res) => {
  const result = await Holding.deleteOne({ _id: req.params.id, userId: req.userId });
  if (!result.deletedCount) throw new HttpError(404, 'Holding not found');
  res.status(204).end();
});

export default router;

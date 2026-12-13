import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { providers } from '../providers/index.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
router.use(requireAuth);

const liveAvailable = () => Boolean(providers.quoteProvider && providers.financialsProvider);

router.get('/', async (req, res) => {
  const user = await User.findById(req.userId).select('dataSource');
  res.json({ dataSource: user?.dataSource ?? 'sample', liveAvailable: liveAvailable() });
});

router.patch('/', validate(z.object({ dataSource: z.enum(['sample', 'live']) })), async (req, res) => {
  if (req.body.dataSource === 'live' && !liveAvailable()) {
    throw new HttpError(409, 'Live NSE/BSE data providers are not configured yet');
  }
  const user = await User.findByIdAndUpdate(req.userId, { dataSource: req.body.dataSource }, { returnDocument: 'after' });
  res.json({ dataSource: user.dataSource, liveAvailable: liveAvailable() });
});

export default router;

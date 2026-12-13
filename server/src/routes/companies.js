import { Router } from 'express';
import { z } from 'zod';
import { Company } from '../models/Company.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Autocomplete: prefix match on symbol or name
router.get('/search', requireAuth, validate(z.object({ q: z.string().min(1).max(50) }), 'query'), async (req, res) => {
  const re = new RegExp('^' + escapeRegex(req.query.q), 'i');
  const items = await Company.find({ $or: [{ symbol: re }, { name: re }] })
    .sort({ symbol: 1 })
    .limit(10)
    .lean();
  res.json({ items });
});

export default router;

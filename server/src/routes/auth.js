import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { User } from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { signTokens, verifyToken } from '../middleware/auth.js';
import { HttpError } from '../utils/httpError.js';
import { config } from '../config/index.js';

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: config.authRateLimit, skip: () => config.env === 'test' });

const credentials = z.object({
  email: z.email(),
  password: z.string().min(8).max(128),
  name: z.string().max(100).optional(),
});

router.post('/register', authLimiter, validate(credentials), async (req, res) => {
  const { email, password, name } = req.body;
  if (await User.exists({ email })) throw new HttpError(409, 'Email already registered');
  const user = await User.create({ email, name, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json({ user: { id: user.id, email: user.email, name: user.name, dataSource: user.dataSource }, ...signTokens(user.id) });
});

router.post('/login', authLimiter, validate(credentials.pick({ email: true, password: true })), async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() });
  if (!user || !(await bcrypt.compare(req.body.password, user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  res.json({ user: { id: user.id, email: user.email, name: user.name, dataSource: user.dataSource }, ...signTokens(user.id) });
});

router.post('/refresh', validate(z.object({ refreshToken: z.string() })), async (req, res) => {
  const { sub } = verifyToken(req.body.refreshToken, 'refresh');
  if (!(await User.exists({ _id: sub }))) throw new HttpError(401, 'User no longer exists');
  res.json(signTokens(sub));
});

export default router;

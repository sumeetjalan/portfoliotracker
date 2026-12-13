import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { HttpError } from '../utils/httpError.js';

export function signTokens(userId) {
  const sub = String(userId);
  return {
    accessToken: jwt.sign({ sub, type: 'access' }, config.jwtSecret, { expiresIn: '15m' }),
    refreshToken: jwt.sign({ sub, type: 'refresh' }, config.jwtSecret, { expiresIn: '7d' }),
  };
}

export function verifyToken(token, type) {
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new HttpError(401, 'Invalid or expired token');
  }
  if (payload.type !== type) throw new HttpError(401, 'Invalid token type');
  return payload;
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Missing token'));
  try {
    req.userId = verifyToken(token, 'access').sub;
    next();
  } catch (err) {
    next(err);
  }
}

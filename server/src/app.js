import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { randomUUID } from 'node:crypto';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { metricsMiddleware } from './middleware/metrics.js';
import { notFound, errorHandler } from './middleware/error.js';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import holdingsRouter from './routes/holdings.js';
import companiesRouter from './routes/companies.js';
import stocksRouter from './routes/stocks.js';
import settingsRouter from './routes/settings.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(pinoHttp({ logger, genReqId: (req) => req.headers['x-request-id'] || randomUUID() }));
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '100kb' }));
  app.use(metricsMiddleware);
  app.use(healthRouter);
  app.use('/api', rateLimit({ windowMs: 60_000, limit: config.rateLimitPerMin, standardHeaders: true, legacyHeaders: false }));
  app.use('/api/auth', authRouter);
  app.use('/api/holdings', holdingsRouter);
  app.use('/api/companies', companiesRouter);
  app.use('/api/stocks', stocksRouter);
  app.use('/api/settings', settingsRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

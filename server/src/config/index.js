import 'dotenv/config';

const env = process.env.NODE_ENV || 'development';
if (env === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production');
}

export const config = {
  env,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/portfolio_tracker',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  rateLimitPerMin: Number(process.env.RATE_LIMIT_PER_MIN) || 300,
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT) || 50, // per 15 min per IP
  schedulerEnabled: process.env.ENABLE_SCHEDULER !== 'false', // run on exactly one API instance
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};

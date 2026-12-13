// Boots the API against an in-memory MongoDB with the starter companies seeded.
// Used by Playwright (webServer) and k6 runs; needs no Docker or installed MongoDB.
// NODE_ENV=test keeps logs quiet, skips background fetches to external sites and auth rate limiting.
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongod = await MongoMemoryServer.create();
process.env.MONGO_URI = `${mongod.getUri()}portfolio_e2e`;
process.env.NODE_ENV = 'test';
process.env.PORT ??= '4100';
process.env.CORS_ORIGIN ??= '*';
process.env.JWT_SECRET ??= 'e2e-secret';

await import('../src/index.js');

const { Company } = await import('../src/models/Company.js');
await Company.insertMany([
  ['RELIANCE', 'Reliance Industries Ltd', 'Energy'],
  ['TCS', 'Tata Consultancy Services Ltd', 'IT'],
  ['INFY', 'Infosys Ltd', 'IT'],
  ['HDFCBANK', 'HDFC Bank Ltd', 'Banking'],
  ['ITC', 'ITC Ltd', 'FMCG'],
].map(([symbol, name, sector]) => ({ symbol, exchange: 'NSE', name, sector })));

const stop = async () => { await mongod.stop(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
console.log(`e2e stack ready on :${process.env.PORT}`);

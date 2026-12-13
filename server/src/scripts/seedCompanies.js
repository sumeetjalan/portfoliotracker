// Seeds a starter company master. Replace with full NSE/BSE master-list import in Phase 3.
import mongoose from 'mongoose';
import { config } from '../config/index.js';
import { Company } from '../models/Company.js';

const nse = [
  ['RELIANCE', 'Reliance Industries Ltd', 'INE002A01018', 'Energy'],
  ['TCS', 'Tata Consultancy Services Ltd', 'INE467B01029', 'IT'],
  ['INFY', 'Infosys Ltd', 'INE009A01021', 'IT'],
  ['HDFCBANK', 'HDFC Bank Ltd', 'INE040A01034', 'Banking'],
  ['ITC', 'ITC Ltd', 'INE154A01025', 'FMCG'],
];

await mongoose.connect(config.mongoUri);
for (const [symbol, name, isin, sector] of nse) {
  await Company.updateOne({ symbol, exchange: 'NSE' }, { symbol, exchange: 'NSE', name, isin, sector }, { upsert: true });
}
console.log(`Seeded ${nse.length} companies`);
await mongoose.disconnect();

// Removes accounts (and their holdings) created by the k6 load test: emails like load_<timestamp>_<n>@example.com.
// Usage: MONGO_URI=... node src/scripts/cleanup-load-users.mjs [--dry-run]
import mongoose from 'mongoose';
import { config } from '../config/index.js';
import { User } from '../models/User.js';
import { Holding } from '../models/Holding.js';

const dry = process.argv.includes('--dry-run');
await mongoose.connect(config.mongoUri);
const users = await User.find({ email: /^load_\d+_\d+@example\.com$/ }, '_id').lean();
const ids = users.map((u) => u._id);
console.log(`${dry ? '[dry run] would delete' : 'deleting'} ${ids.length} load-test users`);
if (!dry && ids.length) {
  const h = await Holding.deleteMany({ userId: { $in: ids } });
  await User.deleteMany({ _id: { $in: ids } });
  console.log(`deleted ${h.deletedCount} holdings`);
}
await mongoose.disconnect();

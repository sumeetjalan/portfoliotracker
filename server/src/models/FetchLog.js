import mongoose from 'mongoose';

const fetchLogSchema = new mongoose.Schema({
  job: { type: String, required: true }, // news | metrics
  symbol: String,
  provider: String,
  ok: { type: Boolean, required: true },
  error: String,
  durationMs: Number,
  at: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 }, // TTL 30 days
});

export const FetchLog = mongoose.model('FetchLog', fetchLogSchema);

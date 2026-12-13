import mongoose from 'mongoose';

const metricSchema = new mongoose.Schema({
  symbol: { type: String, required: true, uppercase: true },
  asOf: { type: Date, required: true },
  price: Number,
  pe: Number,
  pb: Number,
  roe: Number,
  roce: Number,
  revGrowth: Number,
  margin: Number,
  flags: [String],
});
metricSchema.index({ symbol: 1, asOf: -1 });

export const Metric = mongoose.model('Metric', metricSchema);

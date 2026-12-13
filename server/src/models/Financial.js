import mongoose from 'mongoose';

const financialSchema = new mongoose.Schema({
  symbol: { type: String, required: true, uppercase: true },
  period: { type: String, required: true }, // e.g. 2025-03 (period end month)
  periodType: { type: String, enum: ['annual', 'quarterly'], required: true },
  revenue: Number,
  netProfit: Number,
  ebit: Number,
  totalEquity: Number,
  totalAssets: Number,
  currentLiabilities: Number,
  sharesOutstanding: Number,
  sourceUrl: String,
  scope: String, // Consolidated | Standalone
  approximations: [String], // fields estimated rather than reported, e.g. totalEquity
  fetchedAt: { type: Date, default: Date.now },
});
financialSchema.index({ symbol: 1, periodType: 1, period: -1 }, { unique: true });

export const Financial = mongoose.model('Financial', financialSchema);

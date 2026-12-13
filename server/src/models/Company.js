import mongoose from 'mongoose';

const companySchema = new mongoose.Schema({
  symbol: { type: String, required: true, uppercase: true, trim: true },
  exchange: { type: String, enum: ['NSE', 'BSE'], required: true },
  name: { type: String, required: true },
  isin: String,
  sector: String,
});
companySchema.index({ symbol: 1, exchange: 1 }, { unique: true });
companySchema.index({ name: 1 });

export const Company = mongoose.model('Company', companySchema);

import mongoose from 'mongoose';

const newsSchema = new mongoose.Schema({
  symbol: { type: String, required: true, uppercase: true },
  title: { type: String, required: true },
  url: { type: String, required: true },
  source: String,
  publishedAt: { type: Date, required: true },
  hash: { type: String, required: true },
});
newsSchema.index({ symbol: 1, hash: 1 }, { unique: true }); // same story may relate to several symbols
newsSchema.index({ symbol: 1, publishedAt: -1 });

export const News = mongoose.model('News', newsSchema);

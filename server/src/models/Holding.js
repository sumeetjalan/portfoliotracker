import mongoose from 'mongoose';

const holdingSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    symbol: { type: String, required: true, uppercase: true, trim: true },
    exchange: { type: String, enum: ['NSE', 'BSE'], required: true },
    quantity: { type: Number, required: true, min: 0 },
    avgPrice: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);
holdingSchema.index({ userId: 1, symbol: 1, exchange: 1 }, { unique: true });
holdingSchema.index({ symbol: 1 }); // ingestion: distinct symbols across users

export const Holding = mongoose.model('Holding', holdingSchema);

import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, trim: true },
    dataSource: { type: String, enum: ['sample', 'live'], default: 'sample' },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);

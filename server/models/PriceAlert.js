const mongoose = require('mongoose');

const priceAlertSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    targetPrice: {
      type: Number,
      required: true,
      min: 1
    },
    status: {
      type: String,
      enum: ['active', 'triggered', 'paused'],
      default: 'active',
      index: true
    },
    lastCheckedPrice: {
      type: Number,
      default: null
    },
    triggeredPrice: {
      type: Number,
      default: null
    },
    triggeredRetailer: {
      type: String,
      default: null
    },
    triggeredAt: {
      type: Date,
      default: null
    },
    notifiedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

priceAlertSchema.index({ userId: 1, productId: 1 }, { unique: true });

module.exports = mongoose.model('PriceAlert', priceAlertSchema);

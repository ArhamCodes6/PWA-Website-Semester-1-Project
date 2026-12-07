const mongoose = require('mongoose');

const watchlistItemSchema = new mongoose.Schema(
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
    notes: {
      type: String,
      default: '',
      maxlength: 400,
      trim: true
    },
    targetPrice: {
      type: Number,
      default: null,
      min: 1
    }
  },
  { timestamps: true }
);

watchlistItemSchema.index({ userId: 1, productId: 1 }, { unique: true });

module.exports = mongoose.model('WatchlistItem', watchlistItemSchema);

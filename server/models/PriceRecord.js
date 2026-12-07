const mongoose = require('mongoose');

const priceRecordSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    productSlug: {
      type: String,
      required: true,
      index: true
    },
    retailer: {
      type: String,
      required: true,
      trim: true
    },
    price: {
      type: Number,
      required: true,
      min: 0
    },
    originalPrice: {
      type: Number,
      min: 0
    },
    recordedAt: {
      type: Date,
      required: true,
      index: true
    }
  },
  { timestamps: false }
);

priceRecordSchema.index({ productId: 1, recordedAt: 1 });
priceRecordSchema.index({ productSlug: 1, recordedAt: 1 });

module.exports = mongoose.model('PriceRecord', priceRecordSchema);

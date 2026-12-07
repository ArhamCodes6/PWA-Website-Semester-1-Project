const mongoose = require('mongoose');

const retailerOfferSchema = new mongoose.Schema(
  {
    retailer: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    originalPrice: { type: Number, required: true, min: 0 },
    inStock: { type: Boolean, default: true },
    shippingNote: { type: String, default: 'Free delivery' },
    url: { type: String, required: true },
    lastChecked: { type: Date, default: Date.now }
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    externalId: {
      type: String,
      default: null,
      index: true
    },
    source: {
      type: String,
      enum: ['local-dataset', 'external-api'],
      default: 'local-dataset',
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    brand: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    description: {
      type: String,
      default: ''
    },
    imageUrl: {
      type: String,
      required: true
    },
    fallbackIcon: {
      type: String,
      default: 'box'
    },
    specs: {
      type: [String],
      default: []
    },
    retailers: {
      type: [retailerOfferSchema],
      default: []
    },
    currentBestPrice: {
      type: Number,
      required: true,
      index: true
    },
    bestRetailer: {
      type: String,
      required: true
    },
    listedOriginalPrice: {
      type: Number,
      required: true
    },
    avg90dPrice: {
      type: Number,
      required: true
    },
    low90dPrice: {
      type: Number,
      required: true
    },
    high90dPrice: {
      type: Number,
      required: true
    },
    realDiscountPct: {
      type: Number,
      default: 0,
      index: true
    },
    advertisedDiscountPct: {
      type: Number,
      default: 0
    },
    dealVerdict: {
      type: String,
      enum: ['genuine-low', 'good-value', 'fair-price', 'inflated-discount'],
      default: 'fair-price'
    },
    dealVerdictNote: {
      type: String,
      default: ''
    },
    popularity: {
      type: Number,
      default: 50,
      index: true
    },
    rating: {
      type: Number,
      default: 4.5,
      min: 0,
      max: 5
    },
    lastPriceSyncAt: {
      type: Date,
      default: Date.now
    }
  },
  { timestamps: true }
);

productSchema.index({ name: 'text', brand: 'text', category: 'text', description: 'text' });

module.exports = mongoose.model('Product', productSchema);

const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const PriceRecord = require('../models/PriceRecord');
const { syncExternalProducts, getHybridStatus } = require('../services/hybridCatalogService');

const router = express.Router();

function buildHistorySummary(records, days) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const filtered = records.filter((r) => new Date(r.recordedAt) >= cutoff);
  const dailyMap = new Map();
  const retailerDayMaps = new Map();

  for (const r of filtered) {
    const dateKey = new Date(r.recordedAt).toISOString().slice(0, 10);
    const existing = dailyMap.get(dateKey);
    if (!existing || r.price < existing.price) {
      dailyMap.set(dateKey, {
        date: dateKey,
        price: r.price,
        retailer: r.retailer
      });
    }

    if (!retailerDayMaps.has(r.retailer)) {
      retailerDayMaps.set(r.retailer, new Map());
    }
    retailerDayMaps.get(r.retailer).set(dateKey, r.price);
  }

  const series = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const prices = series.map((p) => p.price);
  const low = prices.length ? Math.min(...prices) : 0;
  const high = prices.length ? Math.max(...prices) : 0;
  const avg = prices.length
    ? Math.round(prices.reduce((s, v) => s + v, 0) / prices.length)
    : 0;

  const byRetailer = {};
  for (const [retailerName, dayMap] of retailerDayMaps.entries()) {
    byRetailer[retailerName] = Array.from(dayMap.entries())
      .map(([date, price]) => ({ date, price }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  return { days, low, high, avg, series, byRetailer };
}

router.get('/meta', async (_req, res, next) => {
  try {
    const [categories, retailers, brands, priceBounds] = await Promise.all([
      Product.distinct('category'),
      Product.distinct('retailers.retailer'),
      Product.distinct('brand'),
      Product.aggregate([
        {
          $group: {
            _id: null,
            minPrice: { $min: '$currentBestPrice' },
            maxPrice: { $max: '$currentBestPrice' },
            total: { $sum: 1 }
          }
        }
      ])
    ]);

    const bounds = priceBounds[0] || { minPrice: 0, maxPrice: 6000, total: 0 };

    res.json({
      categories: categories.sort(),
      retailers: retailers.sort(),
      brands: brands.sort(),
      minPrice: bounds.minPrice,
      maxPrice: bounds.maxPrice,
      totalProducts: bounds.total,
      hybrid: getHybridStatus()
    });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const {
      q = '',
      category = '',
      retailer = '',
      brand = '',
      source = '',
      verdict = '',
      minPrice = '',
      maxPrice = '',
      sort = 'popularity'
    } = req.query;

    const query = {};

    const search = String(q).trim();
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [
        { name: regex },
        { brand: regex },
        { category: regex },
        { description: regex },
        { 'retailers.retailer': regex }
      ];
    }

    if (category && category !== 'All') {
      query.category = category;
    }

    if (retailer && retailer !== 'All') {
      query['retailers.retailer'] = retailer;
    }

    if (brand && brand !== 'All') {
      query.brand = brand;
    }

    if (source && source !== 'all') {
      query.source = source;
    }

    if (verdict && verdict !== 'all') {
      query.dealVerdict = verdict;
    }

    const minP = Number(minPrice);
    const maxP = Number(maxPrice);
    if ((minPrice !== '' && !Number.isNaN(minP)) || (maxPrice !== '' && !Number.isNaN(maxP))) {
      query.currentBestPrice = {};
      if (minPrice !== '' && !Number.isNaN(minP)) query.currentBestPrice.$gte = minP;
      if (maxPrice !== '' && !Number.isNaN(maxP)) query.currentBestPrice.$lte = maxP;
    }

    let sortObj = { popularity: -1, realDiscountPct: -1 };
    switch (sort) {
      case 'discount':
        sortObj = { realDiscountPct: -1, popularity: -1 };
        break;
      case 'price_asc':
        sortObj = { currentBestPrice: 1 };
        break;
      case 'price_desc':
        sortObj = { currentBestPrice: -1 };
        break;
      case 'newest':
        sortObj = { lastPriceSyncAt: -1 };
        break;
      case 'popularity':
      default:
        sortObj = { popularity: -1, realDiscountPct: -1 };
        break;
    }

    const products = await Product.find(query).sort(sortObj).lean();
    res.json({
      total: products.length,
      hybrid: getHybridStatus(),
      products
    });
  } catch (err) {
    next(err);
  }
});

router.post('/sync-external', async (_req, res, next) => {
  try {
    const result = await syncExternalProducts();
    res.json({
      message:
        result.status === 'synced'
          ? 'External product API synced and merged into catalog.'
          : 'External API unavailable; serving local dataset and cached items.',
      hybrid: result
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:idOrSlug', async (req, res, next) => {
  try {
    const { idOrSlug } = req.params;
    let product = null;

    if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
      product = await Product.findById(idOrSlug).lean();
    }
    if (!product) {
      product = await Product.findOne({ slug: idOrSlug }).lean();
    }
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const records = await PriceRecord.find({ productId: product._id })
      .sort({ recordedAt: 1 })
      .lean();

    const history = {
      '30': buildHistorySummary(records, 30),
      '60': buildHistorySummary(records, 60),
      '90': buildHistorySummary(records, 90)
    };

    res.json({
      product,
      history
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:idOrSlug/history', async (req, res, next) => {
  try {
    const { idOrSlug } = req.params;
    const requestedDays = Number(req.query.days);
    const days = [30, 60, 90].includes(requestedDays) ? requestedDays : 90;

    let product = null;
    if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
      product = await Product.findById(idOrSlug).select('_id slug name').lean();
    }
    if (!product) {
      product = await Product.findOne({ slug: idOrSlug }).select('_id slug name').lean();
    }
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const records = await PriceRecord.find({
      productId: product._id,
      recordedAt: { $gte: cutoff }
    })
      .sort({ recordedAt: 1 })
      .lean();

    const summary = buildHistorySummary(records, days);

    res.json({
      productId: product._id,
      productSlug: product.slug,
      ...summary
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

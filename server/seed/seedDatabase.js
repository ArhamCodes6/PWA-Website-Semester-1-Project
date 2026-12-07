require('dotenv').config();
const bcrypt = require('bcryptjs');
const { connectDB } = require('../config/db');
const User = require('../models/User');
const Product = require('../models/Product');
const PriceRecord = require('../models/PriceRecord');
const WatchlistItem = require('../models/WatchlistItem');
const PriceAlert = require('../models/PriceAlert');
const { SAMPLE_PRODUCTS } = require('./sampleProducts');
const {
  computeProductAnalytics,
  generateHistoricalSeries
} = require('../services/priceAnalytics');

async function seedIfEmpty({ force = false } = {}) {
  const existingCount = await Product.countDocuments({ source: 'local-dataset' });

  if (existingCount === 0 || force) {
    if (force) {
      await PriceRecord.deleteMany({});
      await Product.deleteMany({ source: 'local-dataset' });
    }

    for (let i = 0; i < SAMPLE_PRODUCTS.length; i += 1) {
      const item = SAMPLE_PRODUCTS[i];
      const existing = await Product.findOne({ slug: item.slug });
      if (existing && !force) continue;

      const historyPoints = generateHistoricalSeries({
        basePrice: item.retailers[0].price,
        retailers: item.retailers,
        pattern: item.pattern,
        seedOffset: i + 1,
        days: 90
      });

      // Extract daily minimum series for analytics
      const dailyMinsMap = new Map();
      for (const pt of historyPoints) {
        const dayKey = pt.recordedAt.toISOString().slice(0, 10);
        const prev = dailyMinsMap.get(dayKey);
        if (prev === undefined || pt.price < prev) {
          dailyMinsMap.set(dayKey, pt.price);
        }
      }
      const dailyMins = Array.from(dailyMinsMap.values());
      const analytics = computeProductAnalytics(item.retailers, dailyMins);

      const productDoc = await Product.findOneAndUpdate(
        { slug: item.slug },
        {
          slug: item.slug,
          source: 'local-dataset',
          name: item.name,
          brand: item.brand,
          category: item.category,
          description: item.description,
          imageUrl: item.imageUrl,
          fallbackIcon: item.fallbackIcon,
          specs: item.specs,
          retailers: item.retailers.map((r) => ({ ...r, lastChecked: new Date() })),
          popularity: item.popularity,
          rating: item.rating,
          lastPriceSyncAt: new Date(),
          ...analytics
        },
        { upsert: true, new: true }
      );

      await PriceRecord.deleteMany({ productId: productDoc._id });
      const recordsToInsert = historyPoints.map((pt) => ({
        productId: productDoc._id,
        productSlug: productDoc.slug,
        retailer: pt.retailer,
        price: pt.price,
        originalPrice: pt.originalPrice,
        recordedAt: pt.recordedAt
      }));
      await PriceRecord.insertMany(recordsToInsert, { ordered: false });
    }
  }

  // Ensure demo account exists with realistic watchlist & alerts
  const demoEmail = 'demo@pricetrail.app';
  let demoUser = await User.findOne({ email: demoEmail });
  if (!demoUser) {
    const passwordHash = await bcrypt.hash('Demo1234!', 10);
    demoUser = await User.create({
      name: 'Arham Qazi',
      email: demoEmail,
      passwordHash,
      currency: 'AED'
    });
  }

  if (force) {
    await WatchlistItem.deleteMany({ userId: demoUser._id });
    await PriceAlert.deleteMany({ userId: demoUser._id });
  }

  const demoWatchCount = await WatchlistItem.countDocuments({ userId: demoUser._id });
  if (demoWatchCount === 0) {
    const slugs = [
      {
        slug: 'sony-wh-1000xm5-headphones',
        notes: 'Waiting for sub-AED 960 before finals week.',
        targetPrice: 960
      },
      {
        slug: 'macbook-air-m3-13-16gb',
        notes: 'Check Amazon.ae & Noon for student or bank offer.',
        targetPrice: 3750
      },
      {
        slug: 'dell-ultrasharp-27-4k-u2723qe',
        notes: 'Desk setup upgrade — buy if it stays under AED 1,680.',
        targetPrice: 1680
      },
      {
        slug: 'iphone-16-pro-256gb',
        notes: 'Skip current sale — flagged as inflated discount.',
        targetPrice: 3950
      }
    ];

    for (const entry of slugs) {
      const prod = await Product.findOne({ slug: entry.slug });
      if (!prod) continue;

      await WatchlistItem.findOneAndUpdate(
        { userId: demoUser._id, productId: prod._id },
        {
          userId: demoUser._id,
          productId: prod._id,
          notes: entry.notes,
          targetPrice: entry.targetPrice
        },
        { upsert: true, new: true }
      );

      const isHit = prod.currentBestPrice <= entry.targetPrice;
      await PriceAlert.findOneAndUpdate(
        { userId: demoUser._id, productId: prod._id },
        {
          userId: demoUser._id,
          productId: prod._id,
          targetPrice: entry.targetPrice,
          status: isHit ? 'triggered' : 'active',
          lastCheckedPrice: prod.currentBestPrice,
          triggeredPrice: isHit ? prod.currentBestPrice : null,
          triggeredRetailer: isHit ? prod.bestRetailer : null,
          triggeredAt: isHit ? new Date(Date.now() - 1000 * 60 * 35) : null
        },
        { upsert: true, new: true }
      );
    }
  }

  return {
    productsCount: await Product.countDocuments(),
    priceRecordsCount: await PriceRecord.countDocuments()
  };
}

if (require.main === module) {
  (async () => {
    try {
      await connectDB();
      const force = process.argv.includes('--force');
      const result = await seedIfEmpty({ force });
      console.log(
        `Seed complete: ${result.productsCount} products, ${result.priceRecordsCount} price history records.`
      );
      process.exit(0);
    } catch (err) {
      console.error('Seed failed:', err.message);
      process.exit(1);
    }
  })();
}

module.exports = { seedIfEmpty };

const Product = require('../models/Product');
const PriceRecord = require('../models/PriceRecord');
const {
  computeProductAnalytics,
  extractDailyMinPrices,
  generateHistoricalSeries
} = require('./priceAnalytics');

const USD_TO_AED = 3.67;
const EXTERNAL_ENDPOINTS = [
  { url: 'https://dummyjson.com/products/category/smartphones?limit=4', category: 'Phones', fallbackIcon: 'phone' },
  { url: 'https://dummyjson.com/products/category/laptops?limit=4', category: 'Laptops', fallbackIcon: 'laptop' },
  { url: 'https://dummyjson.com/products/category/mobile-accessories?limit=4', category: 'Audio', fallbackIcon: 'audio' }
];

const hybridState = {
  enabled: process.env.EXTERNAL_API_ENABLED !== 'false',
  status: 'idle',
  provider: 'DummyJSON Live Product API',
  lastSyncedAt: null,
  lastError: null,
  externalCount: 0
};

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

async function fetchJsonWithTimeout(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeExternalProduct(raw, mappedCategory, fallbackIcon, index) {
  const baseAed = Math.max(79, Math.round((Number(raw.price) || 99) * USD_TO_AED));
  const discountRatio = Math.min(0.32, Math.max(0.08, (Number(raw.discountPercentage) || 12) / 100));
  const originalAed = Math.round(baseAed / (1 - discountRatio));

  const query = encodeURIComponent(raw.title || 'electronics');
  const retailers = [
    {
      retailer: 'Amazon.ae',
      price: baseAed,
      originalPrice: originalAed,
      inStock: (raw.stock || 10) > 0,
      shippingNote: 'Free Prime delivery',
      url: `https://www.amazon.ae/s?k=${query}`,
      lastChecked: new Date()
    },
    {
      retailer: 'Noon',
      price: Math.round(baseAed * (1.03 + (index % 3) * 0.015)),
      originalPrice: originalAed,
      inStock: true,
      shippingNote: 'Express delivery',
      url: `https://www.noon.com/uae-en/search/?q=${query}`,
      lastChecked: new Date()
    },
    {
      retailer: 'Sharaf DG',
      price: Math.round(baseAed * (1.07 + (index % 2) * 0.02)),
      originalPrice: originalAed,
      inStock: true,
      shippingNote: 'UAE warranty included',
      url: `https://uae.sharafdg.com/?q=${query}`,
      lastChecked: new Date()
    }
  ];

  const patterns = ['genuine-low', 'seasonal-dip', 'fair-price', 'inflated-trap'];
  const pattern = patterns[index % patterns.length];
  const slug = `ext-${slugify(raw.title)}-${raw.id}`;

  const specs = [];
  if (raw.brand) specs.push(raw.brand);
  if (raw.warrantyInformation) specs.push(raw.warrantyInformation);
  if (raw.shippingInformation) specs.push(raw.shippingInformation);
  if (raw.rating) specs.push(`${Number(raw.rating).toFixed(1)} rating`);

  return {
    slug,
    externalId: `dummyjson-${raw.id}`,
    source: 'external-api',
    name: raw.title,
    brand: raw.brand || 'Global Brand',
    category: mappedCategory,
    description: raw.description || 'Live catalog item normalized via PriceTrail hybrid API.',
    imageUrl: raw.thumbnail || (raw.images && raw.images[0]) || `/images/products/fallback-${fallbackIcon}.svg`,
    fallbackIcon,
    specs: specs.slice(0, 4),
    retailers,
    popularity: Math.min(92, Math.max(60, Math.round((Number(raw.rating) || 4.2) * 18))),
    rating: Number(raw.rating) || 4.4,
    pattern
  };
}

async function syncExternalProducts() {
  if (!hybridState.enabled) {
    hybridState.status = 'disabled';
    hybridState.externalCount = await Product.countDocuments({ source: 'external-api' });
    return getHybridStatus();
  }

  try {
    const settled = await Promise.allSettled(
      EXTERNAL_ENDPOINTS.map(async (ep) => {
        const data = await fetchJsonWithTimeout(ep.url, 12000);
        const list = Array.isArray(data.products) ? data.products : [];
        return list.map((item, idx) =>
          normalizeExternalProduct(item, ep.category, ep.fallbackIcon, idx)
        );
      })
    );

    const normalized = [];
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        normalized.push(...result.value);
      }
    }

    if (normalized.length === 0) {
      throw new Error('External API unreachable or returned zero products');
    }

    let upserted = 0;
    for (let i = 0; i < normalized.length; i += 1) {
      const item = normalized[i];
      const existing = await Product.findOne({ slug: item.slug });

      const existingHist = existing
        ? await PriceRecord.find({ productId: existing._id })
            .sort({ recordedAt: 1 })
            .select('price recordedAt')
            .lean()
        : [];

      let dailyMins = [];
      let historyPoints = null;

      if (!existing || existingHist.length === 0) {
        historyPoints = generateHistoricalSeries({
          basePrice: item.retailers[0].price,
          retailers: item.retailers,
          pattern: item.pattern,
          seedOffset: 40 + i,
          days: 90
        });
        const map = new Map();
        for (const pt of historyPoints) {
          const k = pt.recordedAt.toISOString().slice(0, 10);
          if (!map.has(k) || pt.price < map.get(k)) map.set(k, pt.price);
        }
        dailyMins = Array.from(map.values());
      } else {
        dailyMins = extractDailyMinPrices(existingHist, 90);
      }

      const analytics = computeProductAnalytics(item.retailers, dailyMins);

      const doc = await Product.findOneAndUpdate(
        { slug: item.slug },
        {
          slug: item.slug,
          externalId: item.externalId,
          source: 'external-api',
          name: item.name,
          brand: item.brand,
          category: item.category,
          description: item.description,
          imageUrl: item.imageUrl,
          fallbackIcon: item.fallbackIcon,
          specs: item.specs,
          retailers: item.retailers,
          popularity: item.popularity,
          rating: item.rating,
          lastPriceSyncAt: new Date(),
          ...analytics
        },
        { upsert: true, new: true }
      );

      if (historyPoints) {
        await PriceRecord.insertMany(
          historyPoints.map((pt) => ({
            productId: doc._id,
            productSlug: doc.slug,
            retailer: pt.retailer,
            price: pt.price,
            originalPrice: pt.originalPrice,
            recordedAt: pt.recordedAt
          })),
          { ordered: false }
        );
      }
      upserted += 1;
    }

    hybridState.status = 'synced';
    hybridState.lastSyncedAt = new Date().toISOString();
    hybridState.lastError = null;
    hybridState.externalCount = await Product.countDocuments({ source: 'external-api' });

    return { ...getHybridStatus(), upserted };
  } catch (err) {
    const cachedExternalCount = await Product.countDocuments({ source: 'external-api' });
    hybridState.status = cachedExternalCount > 0 ? 'cached-fallback' : 'local-only-fallback';
    hybridState.lastError = err.message;
    hybridState.externalCount = cachedExternalCount;
    return getHybridStatus();
  }
}

function getHybridStatus() {
  return { ...hybridState };
}

module.exports = { syncExternalProducts, getHybridStatus };

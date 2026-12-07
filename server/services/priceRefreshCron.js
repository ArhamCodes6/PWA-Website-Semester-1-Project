const cron = require('node-cron');
const Product = require('../models/Product');
const PriceRecord = require('../models/PriceRecord');
const { computeProductAnalytics, extractDailyMinPrices } = require('./priceAnalytics');
const { evaluateAlerts } = require('./alertService');

const cronState = {
  active: false,
  schedule: process.env.CRON_SCHEDULE || '*/15 * * * *',
  lastRunAt: null,
  totalRuns: 0,
  lastUpdatedProducts: 0,
  lastAlertsTriggered: 0
};

let scheduledTask = null;

/**
 * Simulates realistic retailer dynamic pricing movements on a subset of products,
 * writes new PriceRecord entries into MongoDB, recalculates 90-day analytics,
 * and evaluates active price alerts.
 */
async function runPriceRefreshJob({ sampleSize = 4 } = {}) {
  const products = await Product.find().sort({ lastPriceSyncAt: 1 }).limit(sampleSize);
  let updatedCount = 0;

  for (const product of products) {
    if (!product.retailers || product.retailers.length === 0) continue;

    // Pick one retailer and adjust its price realistically by -2.5% to +2%
    const idx = Math.floor(Math.random() * product.retailers.length);
    const deltaPct = (Math.random() * 0.045) - 0.025;
    const offer = product.retailers[idx];
    const minFloor = Math.round(product.low90dPrice * 0.9);
    const maxCeil = Math.round(product.high90dPrice * 1.08);
    const nextPrice = Math.min(
      maxCeil,
      Math.max(minFloor, Math.round(offer.price * (1 + deltaPct)))
    );

    offer.price = nextPrice;
    offer.lastChecked = new Date();

    await PriceRecord.create({
      productId: product._id,
      productSlug: product.slug,
      retailer: offer.retailer,
      price: nextPrice,
      originalPrice: offer.originalPrice,
      recordedAt: new Date()
    });

    const hist = await PriceRecord.find({ productId: product._id })
      .sort({ recordedAt: 1 })
      .select('price recordedAt')
      .lean();

    const analytics = computeProductAnalytics(
      product.retailers,
      extractDailyMinPrices(hist, 90)
    );
    Object.assign(product, analytics, { lastPriceSyncAt: new Date() });
    await product.save();
    updatedCount += 1;
  }

  const triggered = await evaluateAlerts();

  cronState.lastRunAt = new Date().toISOString();
  cronState.totalRuns += 1;
  cronState.lastUpdatedProducts = updatedCount;
  cronState.lastAlertsTriggered = triggered.length;

  return {
    updatedProducts: updatedCount,
    triggeredAlerts: triggered,
    ranAt: cronState.lastRunAt
  };
}

function startPriceRefreshCron() {
  if (scheduledTask) return cronState;

  const schedule = cron.validate(cronState.schedule)
    ? cronState.schedule
    : '*/15 * * * *';

  scheduledTask = cron.schedule(schedule, async () => {
    try {
      await runPriceRefreshJob({ sampleSize: 4 });
    } catch (err) {
      console.error('[PriceRefreshCron] Tick error:', err.message);
    }
  });

  cronState.active = true;
  cronState.schedule = schedule;
  return cronState;
}

function getCronStatus() {
  return { ...cronState };
}

module.exports = { startPriceRefreshCron, runPriceRefreshJob, getCronStatus };

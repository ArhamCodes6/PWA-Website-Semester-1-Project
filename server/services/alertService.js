const PriceAlert = require('../models/PriceAlert');
const Product = require('../models/Product');
const PriceRecord = require('../models/PriceRecord');
const PushSubscription = require('../models/PushSubscription');
const { webpush, initVapid } = require('../config/vapid');
const { computeProductAnalytics, extractDailyMinPrices } = require('./priceAnalytics');

async function sendPushToUser(userId, payload) {
  initVapid();
  const subs = await PushSubscription.find({ userId });
  if (subs.length === 0) {
    return { sent: 0, failed: 0, totalSubscriptions: 0 };
  }

  let sent = 0;
  let failed = 0;
  const serialized = JSON.stringify(payload);

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: sub.keys
        },
        serialized
      );
      sent += 1;
    } catch (err) {
      failed += 1;
      if (err.statusCode === 404 || err.statusCode === 410) {
        await PushSubscription.deleteOne({ _id: sub._id });
      }
    }
  }

  return { sent, failed, totalSubscriptions: subs.length };
}

async function evaluateAlerts({ userId = null } = {}) {
  const filter = { status: 'active' };
  if (userId) filter.userId = userId;

  const activeAlerts = await PriceAlert.find(filter).populate('productId');
  const triggeredList = [];

  for (const alert of activeAlerts) {
    const product = alert.productId;
    if (!product) continue;

    alert.lastCheckedPrice = product.currentBestPrice;

    if (product.currentBestPrice <= alert.targetPrice) {
      alert.status = 'triggered';
      alert.triggeredPrice = product.currentBestPrice;
      alert.triggeredRetailer = product.bestRetailer;
      alert.triggeredAt = new Date();

      const pushResult = await sendPushToUser(alert.userId, {
        title: `Price target hit: ${product.name}`,
        body: `Now AED ${product.currentBestPrice.toLocaleString()} at ${product.bestRetailer} (your target: AED ${alert.targetPrice.toLocaleString()}).`,
        url: `/#/product/${product.slug}`,
        tag: `pricetrail-alert-${alert._id}`,
        productSlug: product.slug,
        price: product.currentBestPrice,
        retailer: product.bestRetailer
      });

      if (pushResult.sent > 0) {
        alert.notifiedAt = new Date();
      }

      triggeredList.push({
        alertId: alert._id.toString(),
        productName: product.name,
        productSlug: product.slug,
        targetPrice: alert.targetPrice,
        currentBestPrice: product.currentBestPrice,
        bestRetailer: product.bestRetailer,
        pushDelivered: pushResult.sent
      });
    }

    await alert.save();
  }

  return triggeredList;
}

async function simulatePriceDropForAlert(alertId, userId) {
  const alert = await PriceAlert.findOne({ _id: alertId, userId }).populate('productId');
  if (!alert || !alert.productId) {
    return null;
  }

  const product = alert.productId;
  const newTargetHitPrice = Math.max(
    25,
    Math.min(
      Math.round(alert.targetPrice * 0.96),
      alert.targetPrice - 10
    )
  );

  // Drop the cheapest retailer's offer below the target price
  const sortedRetailers = [...product.retailers].sort((a, b) => a.price - b.price);
  const winningRetailerName = sortedRetailers[0] ? sortedRetailers[0].retailer : 'Amazon.ae';

  product.retailers = product.retailers.map((offer) => {
    const obj = offer.toObject ? offer.toObject() : { ...offer };
    if (obj.retailer === winningRetailerName) {
      return {
        ...obj,
        price: newTargetHitPrice,
        lastChecked: new Date()
      };
    }
    return { ...obj, lastChecked: new Date() };
  });

  // Append a new historical price record
  await PriceRecord.create({
    productId: product._id,
    productSlug: product.slug,
    retailer: winningRetailerName,
    price: newTargetHitPrice,
    originalPrice: product.listedOriginalPrice,
    recordedAt: new Date()
  });

  const hist = await PriceRecord.find({ productId: product._id })
    .select('price recordedAt')
    .lean();
  const analytics = computeProductAnalytics(
    product.retailers,
    extractDailyMinPrices(hist, 90)
  );

  Object.assign(product, analytics, { lastPriceSyncAt: new Date() });
  await product.save();

  // Re-activate alert if it was paused so evaluation triggers cleanly
  if (alert.status !== 'active') {
    alert.status = 'active';
    await alert.save();
  }

  const triggered = await evaluateAlerts({ userId });
  const updatedAlert = await PriceAlert.findById(alert._id).populate('productId');

  return {
    alert: updatedAlert,
    product,
    triggered
  };
}

module.exports = { sendPushToUser, evaluateAlerts, simulatePriceDropForAlert };

const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const PriceAlert = require('../models/PriceAlert');
const Product = require('../models/Product');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { evaluateAlerts, simulatePriceDropForAlert } = require('../services/alertService');
const { runPriceRefreshJob } = require('../services/priceRefreshCron');

const router = express.Router();

const createAlertSchema = z
  .object({
    productId: z.string().optional(),
    productSlug: z.string().optional(),
    targetPrice: z.coerce
      .number({ invalid_type_error: 'Enter a valid target price in AED.' })
      .finite()
      .min(1, 'Target price must be at least 1 AED.')
      .max(1000000, 'Target price exceeds maximum limit.')
  })
  .refine((d) => Boolean(d.productId || d.productSlug), {
    message: 'Either productId or productSlug is required.'
  });

const updateAlertSchema = z.object({
  targetPrice: z.coerce
    .number({ invalid_type_error: 'Target price must be a positive number.' })
    .finite()
    .min(1, 'Target price must be at least 1 AED.')
    .max(1000000)
    .optional(),
  status: z.enum(['active', 'paused']).optional()
});

router.use(requireAuth);

function formatAlert(doc) {
  return {
    _id: doc._id,
    targetPrice: doc.targetPrice,
    status: doc.status,
    lastCheckedPrice: doc.lastCheckedPrice,
    triggeredPrice: doc.triggeredPrice,
    triggeredRetailer: doc.triggeredRetailer,
    triggeredAt: doc.triggeredAt,
    notifiedAt: doc.notifiedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    product: doc.productId
  };
}

router.get('/', async (req, res, next) => {
  try {
    const alerts = await PriceAlert.find({ userId: req.user._id })
      .populate('productId')
      .sort({ status: -1, updatedAt: -1 })
      .lean();

    const normalized = alerts.filter((a) => a.productId).map(formatAlert);
    res.json({ alerts: normalized });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createAlertSchema), async (req, res, next) => {
  try {
    const { productId, productSlug, targetPrice } = req.body;

    let product = null;
    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      product = await Product.findById(productId);
    } else if (productSlug) {
      product = await Product.findOne({ slug: productSlug });
    }

    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const roundedTarget = Math.round(targetPrice);
    const alreadyHit = product.currentBestPrice <= roundedTarget;

    const alert = await PriceAlert.findOneAndUpdate(
      { userId: req.user._id, productId: product._id },
      {
        userId: req.user._id,
        productId: product._id,
        targetPrice: roundedTarget,
        status: alreadyHit ? 'triggered' : 'active',
        lastCheckedPrice: product.currentBestPrice,
        triggeredPrice: alreadyHit ? product.currentBestPrice : null,
        triggeredRetailer: alreadyHit ? product.bestRetailer : null,
        triggeredAt: alreadyHit ? new Date() : null
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).populate('productId');

    res.status(201).json({
      alert: formatAlert(alert),
      immediateHit: alreadyHit
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateAlertSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid alert ID.' });
    }

    const alert = await PriceAlert.findOne({ _id: id, userId: req.user._id }).populate('productId');
    if (!alert) {
      return res.status(404).json({ error: 'Price alert not found.' });
    }

    if (req.body.targetPrice !== undefined) {
      alert.targetPrice = Math.round(req.body.targetPrice);
      if (alert.productId && alert.productId.currentBestPrice <= alert.targetPrice) {
        alert.status = 'triggered';
        alert.triggeredPrice = alert.productId.currentBestPrice;
        alert.triggeredRetailer = alert.productId.bestRetailer;
        alert.triggeredAt = new Date();
      } else if (alert.status === 'triggered') {
        alert.status = 'active';
        alert.triggeredPrice = null;
        alert.triggeredRetailer = null;
        alert.triggeredAt = null;
      }
    }

    if (req.body.status) {
      alert.status = req.body.status;
      if (req.body.status === 'active') {
        alert.triggeredPrice = null;
        alert.triggeredRetailer = null;
        alert.triggeredAt = null;
      }
    }

    await alert.save();
    res.json({ alert: formatAlert(alert) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    let deleted = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      deleted = await PriceAlert.findOneAndDelete({ _id: id, userId: req.user._id });
      if (!deleted) {
        deleted = await PriceAlert.findOneAndDelete({ productId: id, userId: req.user._id });
      }
    }

    if (!deleted) {
      return res.status(404).json({ error: 'Price alert not found.' });
    }

    res.json({ deleted: true, id: deleted._id.toString() });
  } catch (err) {
    next(err);
  }
});

router.post('/check-now', async (req, res, next) => {
  try {
    const refresh = await runPriceRefreshJob({ sampleSize: 6 });
    const userTriggered = await evaluateAlerts({ userId: req.user._id });
    const allTriggered = [
      ...refresh.triggeredAlerts,
      ...userTriggered.filter(
        (t) => !refresh.triggeredAlerts.some((r) => r.alertId === t.alertId)
      )
    ];

    res.json({
      checkedAt: refresh.ranAt,
      updatedProducts: refresh.updatedProducts,
      triggeredAlerts: allTriggered
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/simulate-drop', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid alert ID.' });
    }

    const result = await simulatePriceDropForAlert(id, req.user._id);
    if (!result) {
      return res.status(404).json({ error: 'Price alert not found.' });
    }

    res.json({
      alert: formatAlert(result.alert),
      product: result.product,
      triggered: result.triggered
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const WatchlistItem = require('../models/WatchlistItem');
const Product = require('../models/Product');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();

const optionalTargetPrice = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isNaN(n) ? NaN : Math.round(n);
  })
  .refine((val) => val === null || (!Number.isNaN(val) && val >= 1 && val <= 1000000), {
    message: 'Target price must be a positive number.'
  });

const createWatchlistSchema = z
  .object({
    productId: z.string().optional(),
    productSlug: z.string().optional(),
    notes: z.string().trim().max(400, 'Notes cannot exceed 400 characters.').optional().default(''),
    targetPrice: optionalTargetPrice.optional().default(null)
  })
  .refine((d) => Boolean(d.productId || d.productSlug), {
    message: 'Either productId or productSlug is required.'
  });

const updateWatchlistSchema = z.object({
  notes: z.string().trim().max(400, 'Notes cannot exceed 400 characters.').optional(),
  targetPrice: optionalTargetPrice.optional()
});

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const items = await WatchlistItem.find({ userId: req.user._id })
      .populate('productId')
      .sort({ updatedAt: -1 })
      .lean();

    const normalized = items
      .filter((item) => item.productId)
      .map((item) => ({
        _id: item._id,
        notes: item.notes || '',
        targetPrice: item.targetPrice,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        product: item.productId
      }));

    res.json({ items: normalized });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createWatchlistSchema), async (req, res, next) => {
  try {
    const { productId, productSlug, notes, targetPrice } = req.body;
    let product = null;

    if (productId && mongoose.Types.ObjectId.isValid(productId)) {
      product = await Product.findById(productId);
    } else if (productSlug) {
      product = await Product.findOne({ slug: productSlug });
    }

    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const item = await WatchlistItem.findOneAndUpdate(
      { userId: req.user._id, productId: product._id },
      {
        userId: req.user._id,
        productId: product._id,
        notes,
        targetPrice
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).populate('productId');

    res.status(201).json({
      item: {
        _id: item._id,
        notes: item.notes,
        targetPrice: item.targetPrice,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        product: item.productId
      }
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateWatchlistSchema), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid watchlist item ID.' });
    }

    const updates = {};
    if (req.body.notes !== undefined) updates.notes = req.body.notes;
    if (req.body.targetPrice !== undefined) updates.targetPrice = req.body.targetPrice;

    const item = await WatchlistItem.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      updates,
      { new: true }
    ).populate('productId');

    if (!item) {
      return res.status(404).json({ error: 'Watchlist item not found.' });
    }

    res.json({
      item: {
        _id: item._id,
        notes: item.notes,
        targetPrice: item.targetPrice,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        product: item.productId
      }
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    let deleted = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      deleted = await WatchlistItem.findOneAndDelete({ _id: id, userId: req.user._id });
      if (!deleted) {
        deleted = await WatchlistItem.findOneAndDelete({ productId: id, userId: req.user._id });
      }
    } else {
      const product = await Product.findOne({ slug: id }).select('_id');
      if (product) {
        deleted = await WatchlistItem.findOneAndDelete({
          productId: product._id,
          userId: req.user._id
        });
      }
    }

    if (!deleted) {
      return res.status(404).json({ error: 'Watchlist item not found.' });
    }

    res.json({ deleted: true, id: deleted._id.toString() });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

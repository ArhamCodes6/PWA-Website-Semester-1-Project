const express = require('express');
const { z } = require('zod');
const PushSubscription = require('../models/PushSubscription');
const { getVapidPublicKey } = require('../config/vapid');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { sendPushToUser } = require('../services/alertService');

const router = express.Router();

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url('Invalid Web Push endpoint URL.'),
    keys: z.object({
      p256dh: z.string().min(10, 'Missing p256dh key.'),
      auth: z.string().min(6, 'Missing auth key.')
    })
  })
});

router.get('/vapid-public-key', (_req, res) => {
  res.json({ publicKey: getVapidPublicKey() });
});

router.post('/subscribe', requireAuth, validate(subscribeSchema), async (req, res, next) => {
  try {
    const { subscription } = req.body;

    await PushSubscription.findOneAndUpdate(
      { endpoint: subscription.endpoint },
      {
        userId: req.user._id,
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth
        },
        userAgent: req.headers['user-agent'] || ''
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ subscribed: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/subscribe', requireAuth, async (req, res, next) => {
  try {
    const endpoint = req.body && req.body.endpoint;
    if (endpoint) {
      await PushSubscription.deleteOne({ userId: req.user._id, endpoint });
    } else {
      await PushSubscription.deleteMany({ userId: req.user._id });
    }
    res.json({ subscribed: false });
  } catch (err) {
    next(err);
  }
});

router.post('/test', requireAuth, async (req, res, next) => {
  try {
    const result = await sendPushToUser(req.user._id, {
      title: 'PriceTrail push notifications active',
      body: 'You will be notified automatically whenever a tracked product reaches your target price.',
      url: '/#/alerts',
      tag: 'pricetrail-test-push'
    });
    res.json({
      message:
        result.sent > 0
          ? 'Test push notification sent.'
          : 'No active push subscription found on this account.',
      result
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

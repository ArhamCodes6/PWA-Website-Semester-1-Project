const express = require('express');
const Product = require('../models/Product');
const PriceRecord = require('../models/PriceRecord');
const User = require('../models/User');
const { getDBStatus } = require('../config/db');
const { getCronStatus } = require('../services/priceRefreshCron');
const { getHybridStatus } = require('../services/hybridCatalogService');

const router = express.Router();

router.get('/', async (_req, res) => {
  const db = getDBStatus();
  let counts = { products: 0, priceRecords: 0, users: 0 };

  if (db.connected) {
    try {
      const [products, priceRecords, users] = await Promise.all([
        Product.countDocuments(),
        PriceRecord.countDocuments(),
        User.countDocuments()
      ]);
      counts = { products, priceRecords, users };
    } catch {
      // ignore count error
    }
  }

  res.json({
    status: db.connected ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database: db,
    counts,
    hybrid: getHybridStatus(),
    cron: getCronStatus()
  });
});

module.exports = router;

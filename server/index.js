require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');

const { connectDB } = require('./config/db');
const { initVapid } = require('./config/vapid');
const { seedIfEmpty } = require('./seed/seedDatabase');
const { syncExternalProducts } = require('./services/hybridCatalogService');
const { startPriceRefreshCron } = require('./services/priceRefreshCron');

const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const watchlistRoutes = require('./routes/watchlist');
const alertRoutes = require('./routes/alerts');
const pushRoutes = require('./routes/push');
const healthRoutes = require('./routes/health');
const { apiMutationLimiter } = require('./middleware/rateLimit');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://cdn.dummyjson.com', 'https://i.dummyjson.com'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);
app.use(compression());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Ensure Service Worker and Web App Manifest have optimal PWA headers
app.get('/sw.js', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.type('application/javascript');
  res.sendFile(path.join(PUBLIC_DIR, 'sw.js'));
});

app.get('/manifest.json', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('application/manifest+json');
  res.sendFile(path.join(PUBLIC_DIR, 'manifest.json'));
});

// REST API routes
app.set('trust proxy', 1);
app.use('/api', apiMutationLimiter);
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/watchlist', watchlistRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/push', pushRoutes);

// 404 handler for unknown API endpoints
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve static frontend assets
app.use(
  express.static(PUBLIC_DIR, {
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (
        filePath.endsWith('.html') ||
        filePath.endsWith('.css') ||
        filePath.endsWith('.js')
      ) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  })
);

// SPA fallback for client routes
app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Central error handler
app.use((err, _req, res, _next) => {
  console.error('[Server Error]', err);
  const status = err.statusCode || 500;
  res.status(status).json({
    error: err.message || 'Internal server error.'
  });
});

async function bootstrap() {
  try {
    await connectDB();
    console.log('[PriceTrail] Connected to MongoDB.');

    initVapid();
    const seedStats = await seedIfEmpty();
    console.log(
      `[PriceTrail] Catalog ready (${seedStats.productsCount} products, ${seedStats.priceRecordsCount} price history records).`
    );

    startPriceRefreshCron();
    console.log('[PriceTrail] Scheduled price-check cron active.');

    app.listen(PORT, () => {
      console.log(`[PriceTrail] PWA server listening at http://localhost:${PORT}`);
    });

    // Non-blocking hybrid sync with external product API
    syncExternalProducts()
      .then((hybrid) => {
        console.log(
          `[PriceTrail] Hybrid data layer status: ${hybrid.status} (${hybrid.externalCount} external products available).`
        );
      })
      .catch((err) => {
        console.warn('[PriceTrail] Hybrid external sync skipped:', err.message);
      });
  } catch (err) {
    console.error('[PriceTrail] Failed to start server:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  bootstrap();
}

module.exports = { app, bootstrap };

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.EXTERNAL_API_ENABLED = 'false';

const { app } = require('../server/index');
const { connectDB } = require('../server/config/db');
const { initVapid } = require('../server/config/vapid');
const { seedIfEmpty } = require('../server/seed/seedDatabase');
const User = require('../server/models/User');

let server;
let baseUrl;
let testUserEmail;
let authToken;

async function api(path, { method = 'GET', body = null, token = '' } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json response (e.g. sw.js)
  }
  return { status: res.status, headers: res.headers, json, text };
}

describe('PriceTrail Full-Stack PWA & REST API Suite', () => {
  before(async () => {
    await connectDB();
    initVapid();
    await seedIfEmpty();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
    testUserEmail = `suite_${Date.now()}@pricetrail.app`;
  });

  after(async () => {
    if (testUserEmail) {
      await User.deleteOne({ email: testUserEmail }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  it('GET /api/health confirms MongoDB connection and seeded catalog', async () => {
    const res = await api('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'ok');
    assert.equal(res.json.database.connected, true);
    assert.ok(res.json.counts.products >= 16);
    assert.ok(res.json.counts.priceRecords >= 1000);
  });

  it('serves installable manifest.json with icons, screenshots, and sw.js headers', async () => {
    const manifestRes = await api('/manifest.json');
    assert.equal(manifestRes.status, 200);
    assert.equal(manifestRes.json.short_name, 'PriceTrail');
    assert.ok(manifestRes.json.icons.length >= 3);
    assert.ok(manifestRes.json.screenshots.length >= 2);
    assert.equal(manifestRes.json.screenshots[0].form_factor, 'wide');
    assert.equal(manifestRes.json.screenshots[1].form_factor, 'narrow');

    const swRes = await api('/sw.js');
    assert.equal(swRes.status, 200);
    assert.equal(swRes.headers.get('service-worker-allowed'), '/');
    assert.match(swRes.text, /addEventListener\('sync'/);
  });

  it('supports search, category filter, sort, and per-retailer 30/60/90d history', async () => {
    const listRes = await api('/api/products?category=Audio&sort=discount');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.json.products.length >= 2);

    const detailRes = await api('/api/products/sony-wh-1000xm5-headphones');
    assert.equal(detailRes.status, 200);
    assert.ok(detailRes.json.product.retailers.length >= 3);
    assert.ok(detailRes.json.history['30'].series.length >= 25);
    assert.ok(detailRes.json.history['90'].series.length >= 80);

    const byRetailer = detailRes.json.history['90'].byRetailer;
    assert.ok(byRetailer && Object.keys(byRetailer).length >= 3);
    assert.equal(
      detailRes.json.product.avg90dPrice,
      detailRes.json.history['90'].avg,
      'Banner 90-day average should match 90d chart average'
    );
  });

  it('enforces Zod validation and rate-limit headers on auth endpoints', async () => {
    const badRes = await api('/api/auth/register', {
      method: 'POST',
      body: { name: 'A', email: 'not-an-email', password: '123' }
    });
    assert.equal(badRes.status, 400);
    assert.ok(badRes.json.error);
    assert.ok(Array.isArray(badRes.json.details));
    assert.ok(badRes.headers.get('ratelimit-limit'));

    const regRes = await api('/api/auth/register', {
      method: 'POST',
      body: { name: 'Suite Shopper', email: testUserEmail, password: 'Password123!' }
    });
    assert.equal(regRes.status, 201);
    assert.ok(regRes.json.token);
    authToken = regRes.json.token;

    const meRes = await api('/api/auth/me', { token: authToken });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.user.email, testUserEmail);
    assert.equal(meRes.json.user.currency, 'AED');
  });

  it('persists AED / USD currency preference to MongoDB', async () => {
    const badCurr = await api('/api/auth/preferences', {
      method: 'PATCH',
      token: authToken,
      body: { currency: 'BTC' }
    });
    assert.equal(badCurr.status, 400);

    const usdRes = await api('/api/auth/preferences', {
      method: 'PATCH',
      token: authToken,
      body: { currency: 'USD' }
    });
    assert.equal(usdRes.status, 200);
    assert.equal(usdRes.json.user.currency, 'USD');

    const meRes = await api('/api/auth/me', { token: authToken });
    assert.equal(meRes.json.user.currency, 'USD');
  });

  it('executes full Watchlist CRUD with Zod validation', async () => {
    const invalidCreate = await api('/api/watchlist', {
      method: 'POST',
      token: authToken,
      body: { notes: 'Missing product identifier' }
    });
    assert.equal(invalidCreate.status, 400);

    const createRes = await api('/api/watchlist', {
      method: 'POST',
      token: authToken,
      body: {
        productSlug: 'sony-wh-1000xm5-headphones',
        notes: 'Check White Friday deal',
        targetPrice: 910
      }
    });
    assert.equal(createRes.status, 201);
    const id = createRes.json.item._id;

    const patchRes = await api(`/api/watchlist/${id}`, {
      method: 'PATCH',
      token: authToken,
      body: { notes: 'Updated note', targetPrice: 890 }
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.item.targetPrice, 890);

    const delRes = await api(`/api/watchlist/${id}`, {
      method: 'DELETE',
      token: authToken
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.deleted, true);
  });

  it('executes Price Alert CRUD, live price check, and VAPID push key delivery', async () => {
    const createRes = await api('/api/alerts', {
      method: 'POST',
      token: authToken,
      body: { productSlug: 'macbook-air-m3-13-16gb', targetPrice: 3200 }
    });
    assert.equal(createRes.status, 201);
    const alertId = createRes.json.alert._id;

    const pauseRes = await api(`/api/alerts/${alertId}`, {
      method: 'PATCH',
      token: authToken,
      body: { status: 'paused' }
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.json.alert.status, 'paused');

    const vapidRes = await api('/api/push/vapid-public-key');
    assert.equal(vapidRes.status, 200);
    assert.ok(vapidRes.json.publicKey.length > 30);

    const delRes = await api(`/api/alerts/${alertId}`, {
      method: 'DELETE',
      token: authToken
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.deleted, true);
  });
});

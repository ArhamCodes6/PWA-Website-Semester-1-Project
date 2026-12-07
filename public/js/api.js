import {
  clearStore,
  deleteRecord,
  enqueueMutation,
  getAllRecords,
  getRecord,
  putRecord,
  replaceStore
} from './db.js';

const TOKEN_KEY = 'pricetrail_jwt_token';
const USER_KEY = 'pricetrail_user_json';
const CURRENCY_KEY = 'pricetrail_currency';

async function triggerBgSync() {
  if ('serviceWorker' in navigator && 'SyncManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.sync) await reg.sync.register('pricetrail-sync');
    } catch {
      // Non-fatal
    }
  }
}

export function getStoredCurrency() {
  const saved = localStorage.getItem(CURRENCY_KEY);
  return saved === 'USD' ? 'USD' : 'AED';
}

export function setStoredCurrency(currency) {
  const normalized = currency === 'USD' ? 'USD' : 'AED';
  localStorage.setItem(CURRENCY_KEY, normalized);
  return normalized;
}

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(token, user) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
    // Mirror JWT to IndexedDB so Background Sync in sw.js can authenticate even if tab closes
    putRecord('meta', { key: 'authToken', value: token, updatedAt: Date.now() }).catch(() => {});
  }
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    if (user.currency) setStoredCurrency(user.currency);
  }
}

export async function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  await Promise.all([
    clearStore('watchlist'),
    clearStore('alerts'),
    clearStore('syncQueue'),
    deleteRecord('meta', 'authToken').catch(() => {})
  ]);
}

export async function updateUserCurrency(currency) {
  const next = setStoredCurrency(currency);
  if (!getAuthToken()) {
    return { currency: next, persistedServer: false };
  }
  try {
    const { data } = await rawRequest('/api/auth/preferences', {
      method: 'PATCH',
      body: { currency: next }
    });
    if (data.user) setSession(getAuthToken(), data.user);
    return { currency: next, user: data.user, persistedServer: true };
  } catch {
    const stored = getStoredUser();
    if (stored) {
      stored.currency = next;
      localStorage.setItem(USER_KEY, JSON.stringify(stored));
    }
    return { currency: next, persistedServer: false };
  }
}

async function rawRequest(path, { method = 'GET', body = null, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getAuthToken();
  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined
    });
  } catch {
    const offlineErr = new Error('Network unreachable');
    offlineErr.isOffline = true;
    throw offlineErr;
  }

  const fromSwCache = res.headers.get('X-PriceTrail-Cache') === 'HIT';
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.isOffline = Boolean((data && data.offline) || res.status === 503);
    throw err;
  }

  return { data, fromSwCache };
}

/* ---------------- Local Offline Filtering & Sorting ---------------- */
function filterAndSortLocal(products, params = {}) {
  let list = [...products];

  const q = String(params.q || '').trim().toLowerCase();
  if (q) {
    list = list.filter((p) => {
      const retailerMatch = (p.retailers || []).some((r) =>
        r.retailer.toLowerCase().includes(q)
      );
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        retailerMatch
      );
    });
  }

  if (params.category && params.category !== 'All') {
    list = list.filter((p) => p.category === params.category);
  }
  if (params.retailer && params.retailer !== 'All') {
    list = list.filter((p) =>
      (p.retailers || []).some((r) => r.retailer === params.retailer)
    );
  }
  if (params.source && params.source !== 'all') {
    list = list.filter((p) => p.source === params.source);
  }
  if (params.verdict && params.verdict !== 'all') {
    list = list.filter((p) => p.dealVerdict === params.verdict);
  }
  if (params.minPrice !== '' && params.minPrice !== undefined) {
    const min = Number(params.minPrice);
    if (!Number.isNaN(min)) list = list.filter((p) => p.currentBestPrice >= min);
  }
  if (params.maxPrice !== '' && params.maxPrice !== undefined) {
    const max = Number(params.maxPrice);
    if (!Number.isNaN(max)) list = list.filter((p) => p.currentBestPrice <= max);
  }

  switch (params.sort) {
    case 'discount':
      list.sort((a, b) => (b.realDiscountPct || 0) - (a.realDiscountPct || 0));
      break;
    case 'price_asc':
      list.sort((a, b) => a.currentBestPrice - b.currentBestPrice);
      break;
    case 'price_desc':
      list.sort((a, b) => b.currentBestPrice - a.currentBestPrice);
      break;
    case 'popularity':
    default:
      list.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
      break;
  }

  return list;
}

/* ---------------- Auth API ---------------- */
export async function login(email, password) {
  const { data } = await rawRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false
  });
  setSession(data.token, data.user);
  return data;
}

export async function register(name, email, password) {
  const { data } = await rawRequest('/api/auth/register', {
    method: 'POST',
    body: { name, email, password },
    auth: false
  });
  setSession(data.token, data.user);
  return data;
}

export async function loginDemo() {
  const { data } = await rawRequest('/api/auth/demo', {
    method: 'POST',
    auth: false
  });
  setSession(data.token, data.user);
  return data;
}

export async function verifySession() {
  if (!getAuthToken()) return null;
  try {
    const { data } = await rawRequest('/api/auth/me');
    setSession(getAuthToken(), data.user);
    return { user: data.user, offline: false };
  } catch (err) {
    if (err.status === 401) {
      await clearSession();
      return null;
    }
    // Keep local session intact when offline!
    const stored = getStoredUser();
    return stored ? { user: stored, offline: true } : null;
  }
}

/* ---------------- Products & Hybrid Catalog API ---------------- */
export async function fetchCatalogMeta() {
  try {
    const { data, fromSwCache } = await rawRequest('/api/products/meta', { auth: false });
    await putRecord('meta', { key: 'catalogMeta', value: data, updatedAt: Date.now() });
    return { meta: data, offline: fromSwCache };
  } catch {
    const saved = await getRecord('meta', 'catalogMeta');
    if (saved && saved.value) {
      return { meta: saved.value, offline: true };
    }
    const products = await getAllRecords('products');
    const categories = [...new Set(products.map((p) => p.category))].sort();
    const retailers = [
      ...new Set(products.flatMap((p) => (p.retailers || []).map((r) => r.retailer)))
    ].sort();
    return {
      meta: {
        categories,
        retailers,
        totalProducts: products.length,
        hybrid: { status: 'offline-indexeddb', externalCount: 0 }
      },
      offline: true
    };
  }
}

export async function fetchProducts(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== '' && v !== null && v !== undefined && v !== 'All' && v !== 'all') {
      qs.set(k, String(v));
    }
  });
  const hasFilters = Array.from(qs.keys()).filter((k) => k !== 'sort').length > 0;
  const queryStr = qs.toString() ? `?${qs.toString()}` : '';

  try {
    const { data, fromSwCache } = await rawRequest(`/api/products${queryStr}`, { auth: false });
    if (Array.isArray(data.products)) {
      if (!hasFilters && !fromSwCache) {
        await replaceStore('products', data.products);
      } else {
        for (const p of data.products) {
          await putRecord('products', p);
        }
      }
    }
    return {
      products: data.products || [],
      total: data.total || 0,
      hybrid: data.hybrid,
      offline: fromSwCache
    };
  } catch {
    const localProducts = await getAllRecords('products');
    const filtered = filterAndSortLocal(localProducts, params);
    return {
      products: filtered,
      total: filtered.length,
      hybrid: { status: 'offline-indexeddb' },
      offline: true
    };
  }
}

export async function fetchProductDetail(slug) {
  try {
    const { data, fromSwCache } = await rawRequest(`/api/products/${encodeURIComponent(slug)}`, {
      auth: false
    });
    if (data.product) {
      await putRecord('products', data.product);
      if (data.history) {
        await putRecord('histories', {
          slug: data.product.slug,
          history: data.history,
          updatedAt: Date.now()
        });
      }
    }
    return { product: data.product, history: data.history, offline: fromSwCache };
  } catch {
    const [product, savedHistory] = await Promise.all([
      getRecord('products', slug),
      getRecord('histories', slug)
    ]);

    if (!product) {
      throw new Error('This product has not been cached for offline viewing yet.');
    }

    // Build graceful synthetic curve from product's cached 90-day stats if history wasn't visited yet
    let history = savedHistory ? savedHistory.history : null;
    if (!history) {
      history = buildOfflineFallbackHistory(product);
    }

    return { product, history, offline: true };
  }
}

function buildOfflineFallbackHistory(product) {
  const buildWindow = (days) => {
    const series = [];
    const now = Date.now();
    const low = product.low90dPrice || product.currentBestPrice;
    const high = product.high90dPrice || product.currentBestPrice;
    const avg = product.avg90dPrice || product.currentBestPrice;

    for (let d = days - 1; d >= 0; d -= 1) {
      const dt = new Date(now - d * 86400000).toISOString().slice(0, 10);
      const t = d === 0 ? 1 : (days - 1 - d) / Math.max(days - 1, 1);
      const val =
        d === 0
          ? product.currentBestPrice
          : Math.round(avg + Math.sin(t * Math.PI * 2.5) * ((high - low) * 0.3));
      series.push({
        date: dt,
        price: Math.max(low, Math.min(high, val)),
        retailer: product.bestRetailer
      });
    }
    return { days, low, high, avg, series };
  };

  return { '30': buildWindow(30), '60': buildWindow(60), '90': buildWindow(90) };
}

export async function triggerExternalSync() {
  const { data } = await rawRequest('/api/products/sync-external', {
    method: 'POST',
    auth: false
  });
  return data;
}

/* ---------------- Watchlist CRUD (Offline-Queue Enabled) ---------------- */
export async function fetchWatchlist() {
  if (!getAuthToken()) return { items: [], offline: false };
  try {
    const { data, fromSwCache } = await rawRequest('/api/watchlist');
    if (!fromSwCache && Array.isArray(data.items)) {
      await replaceStore('watchlist', data.items);
    }
    return { items: data.items || [], offline: fromSwCache };
  } catch (err) {
    if (err.status === 401) throw err;
    const local = await getAllRecords('watchlist');
    return { items: local, offline: true };
  }
}

export async function addToWatchlist(product, { notes = '', targetPrice = null } = {}) {
  try {
    const { data } = await rawRequest('/api/watchlist', {
      method: 'POST',
      body: { productId: product._id, productSlug: product.slug, notes, targetPrice }
    });
    await putRecord('watchlist', data.item);
    return { item: data.item, queuedOffline: false };
  } catch (err) {
    if (!err.isOffline) throw err;
    const offlineItem = {
      _id: `offline-watch-${product.slug}`,
      notes,
      targetPrice,
      product,
      pendingSync: true,
      updatedAt: new Date().toISOString()
    };
    await putRecord('watchlist', offlineItem);
    await enqueueMutation({
      type: 'WATCHLIST_ADD',
      payload: {
        tempId: offlineItem._id,
        productId: product._id,
        productSlug: product.slug,
        notes,
        targetPrice
      }
    });
    await triggerBgSync();
    return { item: offlineItem, queuedOffline: true };
  }
}

export async function updateWatchlistItem(item, { notes, targetPrice }) {
  try {
    if (String(item._id).startsWith('offline-')) {
      const offlineErr = new Error('Offline item awaiting sync');
      offlineErr.isOffline = true;
      throw offlineErr;
    }
    const { data } = await rawRequest(`/api/watchlist/${item._id}`, {
      method: 'PATCH',
      body: { notes, targetPrice }
    });
    await putRecord('watchlist', data.item);
    return { item: data.item, queuedOffline: false };
  } catch (err) {
    if (!err.isOffline) throw err;
    const updated = {
      ...item,
      notes,
      targetPrice,
      pendingSync: true,
      updatedAt: new Date().toISOString()
    };
    await putRecord('watchlist', updated);
    await enqueueMutation({
      type: 'WATCHLIST_UPDATE',
      payload: {
        id: item._id,
        productId: item.product && item.product._id,
        productSlug: item.product && item.product.slug,
        notes,
        targetPrice
      }
    });
    await triggerBgSync();
    return { item: updated, queuedOffline: true };
  }
}

export async function removeWatchlistItem(item) {
  try {
    if (!String(item._id).startsWith('offline-')) {
      await rawRequest(`/api/watchlist/${item._id}`, { method: 'DELETE' });
    }
    await deleteRecord('watchlist', item._id);
    return { queuedOffline: false };
  } catch (err) {
    if (!err.isOffline) throw err;
    await deleteRecord('watchlist', item._id);
    await enqueueMutation({
      type: 'WATCHLIST_REMOVE',
      payload: {
        id: item._id,
        productId: item.product && item.product._id,
        productSlug: item.product && item.product.slug
      }
    });
    await triggerBgSync();
    return { queuedOffline: true };
  }
}

/* ---------------- Price Alerts CRUD (Offline-Queue Enabled) ---------------- */
export async function fetchAlerts() {
  if (!getAuthToken()) return { alerts: [], offline: false };
  try {
    const { data, fromSwCache } = await rawRequest('/api/alerts');
    if (!fromSwCache && Array.isArray(data.alerts)) {
      await replaceStore('alerts', data.alerts);
    }
    return { alerts: data.alerts || [], offline: fromSwCache };
  } catch (err) {
    if (err.status === 401) throw err;
    const local = await getAllRecords('alerts');
    return { alerts: local, offline: true };
  }
}

export async function savePriceAlert(product, targetPrice) {
  const rounded = Math.round(Number(targetPrice));
  try {
    const { data } = await rawRequest('/api/alerts', {
      method: 'POST',
      body: { productId: product._id, productSlug: product.slug, targetPrice: rounded }
    });
    await putRecord('alerts', data.alert);
    return { alert: data.alert, immediateHit: data.immediateHit, queuedOffline: false };
  } catch (err) {
    if (!err.isOffline) throw err;
    const alreadyHit = product.currentBestPrice <= rounded;
    const offlineAlert = {
      _id: `offline-alert-${product.slug}`,
      targetPrice: rounded,
      status: alreadyHit ? 'triggered' : 'active',
      lastCheckedPrice: product.currentBestPrice,
      triggeredPrice: alreadyHit ? product.currentBestPrice : null,
      triggeredRetailer: alreadyHit ? product.bestRetailer : null,
      triggeredAt: alreadyHit ? new Date().toISOString() : null,
      product,
      pendingSync: true,
      updatedAt: new Date().toISOString()
    };
    await putRecord('alerts', offlineAlert);
    await enqueueMutation({
      type: 'ALERT_SAVE',
      payload: {
        tempId: offlineAlert._id,
        productId: product._id,
        productSlug: product.slug,
        targetPrice: rounded
      }
    });
    await triggerBgSync();
    return { alert: offlineAlert, immediateHit: alreadyHit, queuedOffline: true };
  }
}

export async function updatePriceAlert(alert, updates) {
  try {
    if (String(alert._id).startsWith('offline-')) {
      const offlineErr = new Error('Offline item awaiting sync');
      offlineErr.isOffline = true;
      throw offlineErr;
    }
    const { data } = await rawRequest(`/api/alerts/${alert._id}`, {
      method: 'PATCH',
      body: updates
    });
    await putRecord('alerts', data.alert);
    return { alert: data.alert, queuedOffline: false };
  } catch (err) {
    if (!err.isOffline) throw err;
    const updated = {
      ...alert,
      ...updates,
      pendingSync: true,
      updatedAt: new Date().toISOString()
    };
    await putRecord('alerts', updated);
    await enqueueMutation({
      type: 'ALERT_SAVE',
      payload: {
        productId: alert.product && alert.product._id,
        productSlug: alert.product && alert.product.slug,
        targetPrice: updated.targetPrice
      }
    });
    await triggerBgSync();
    return { alert: updated, queuedOffline: true };
  }
}

export async function deletePriceAlert(alert) {
  try {
    if (!String(alert._id).startsWith('offline-')) {
      await rawRequest(`/api/alerts/${alert._id}`, { method: 'DELETE' });
    }
    await deleteRecord('alerts', alert._id);
    return { queuedOffline: false };
  } catch (err) {
    if (!err.isOffline) throw err;
    await deleteRecord('alerts', alert._id);
    await enqueueMutation({
      type: 'ALERT_DELETE',
      payload: {
        id: alert._id,
        productId: alert.product && alert.product._id
      }
    });
    await triggerBgSync();
    return { queuedOffline: true };
  }
}

export async function runLivePriceCheck() {
  const { data } = await rawRequest('/api/alerts/check-now', { method: 'POST' });
  return data;
}

export async function simulateAlertDrop(alertId) {
  const { data } = await rawRequest(`/api/alerts/${alertId}/simulate-drop`, { method: 'POST' });
  if (data.alert) await putRecord('alerts', data.alert);
  if (data.product) await putRecord('products', data.product);
  return data;
}

/* ---------------- Offline Queue Reconciliation ---------------- */
export async function flushOfflineSyncQueue() {
  if (!navigator.onLine || !getAuthToken()) {
    return { synced: 0, remaining: (await getAllRecords('syncQueue')).length };
  }

  const queue = await getAllRecords('syncQueue');
  let synced = 0;

  for (const op of queue) {
    try {
      if (op.type === 'WATCHLIST_ADD' || op.type === 'WATCHLIST_UPDATE') {
        await rawRequest('/api/watchlist', {
          method: 'POST',
          body: {
            productId: op.payload.productId,
            productSlug: op.payload.productSlug,
            notes: op.payload.notes || '',
            targetPrice: op.payload.targetPrice ?? null
          }
        });
      } else if (op.type === 'WATCHLIST_REMOVE') {
        const targetId = String(op.payload.id || '').startsWith('offline-')
          ? op.payload.productId || op.payload.productSlug
          : op.payload.id;
        try {
          await rawRequest(`/api/watchlist/${targetId}`, { method: 'DELETE' });
        } catch (err) {
          if (err.status !== 404) throw err;
        }
      } else if (op.type === 'ALERT_SAVE') {
        await rawRequest('/api/alerts', {
          method: 'POST',
          body: {
            productId: op.payload.productId,
            productSlug: op.payload.productSlug,
            targetPrice: op.payload.targetPrice
          }
        });
      } else if (op.type === 'ALERT_DELETE') {
        const targetId = String(op.payload.id || '').startsWith('offline-')
          ? op.payload.productId
          : op.payload.id;
        try {
          await rawRequest(`/api/alerts/${targetId}`, { method: 'DELETE' });
        } catch (err) {
          if (err.status !== 404) throw err;
        }
      }

      await deleteRecord('syncQueue', op.queueId);
      synced += 1;
    } catch (err) {
      if (err.isOffline) break;
      // Drop permanently malformed queued op after server 4xx
      if (err.status && err.status >= 400 && err.status < 500) {
        await deleteRecord('syncQueue', op.queueId);
      }
    }
  }

  const remaining = (await getAllRecords('syncQueue')).length;
  return { synced, remaining };
}

/* ---------------- Health & Push API ---------------- */
export async function fetchHealth() {
  try {
    const { data, fromSwCache } = await rawRequest('/api/health', { auth: false });
    return { health: data, offline: fromSwCache };
  } catch {
    return { health: null, offline: true };
  }
}

export async function fetchVapidPublicKey() {
  const { data } = await rawRequest('/api/push/vapid-public-key', { auth: false });
  return data.publicKey;
}

export async function savePushSubscription(subscription) {
  const { data } = await rawRequest('/api/push/subscribe', {
    method: 'POST',
    body: { subscription }
  });
  return data;
}

export async function triggerServerTestPush() {
  const { data } = await rawRequest('/api/push/test', { method: 'POST' });
  return data;
}

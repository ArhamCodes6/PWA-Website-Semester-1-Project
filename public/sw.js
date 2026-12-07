/* PriceTrail Service Worker — Cache-First App Shell + Network-First API + Web Push + Background Sync */
const SW_VERSION = 'v1.1.1';
const IDB_NAME = 'pricetrail-offline-db';
const IDB_VERSION = 1;
const SHELL_CACHE = `pricetrail-shell-${SW_VERSION}`;
const API_CACHE = `pricetrail-api-${SW_VERSION}`;
const MEDIA_CACHE = `pricetrail-media-${SW_VERSION}`;

const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/fonts.css',
  '/css/styles.css',
  '/vendor/chart.umd.min.js',
  '/js/db.js',
  '/js/api.js',
  '/js/charts.js',
  '/js/pwa.js',
  '/js/app.js',
  '/fonts/bricolage-grotesque-latin-500-normal.woff2',
  '/fonts/bricolage-grotesque-latin-600-normal.woff2',
  '/fonts/bricolage-grotesque-latin-700-normal.woff2',
  '/fonts/bricolage-grotesque-latin-800-normal.woff2',
  '/fonts/ibm-plex-sans-latin-400-normal.woff2',
  '/fonts/ibm-plex-sans-latin-500-normal.woff2',
  '/fonts/ibm-plex-sans-latin-600-normal.woff2',
  '/fonts/ibm-plex-sans-latin-700-normal.woff2',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/images/products/sony-wh-1000xm5-headphones.svg',
  '/images/products/apple-airpods-pro-2-usbc.svg',
  '/images/products/samsung-galaxy-s25-256gb.svg',
  '/images/products/iphone-16-pro-256gb.svg',
  '/images/products/macbook-air-m3-13-16gb.svg',
  '/images/products/lenovo-thinkpad-x1-carbon-g12.svg',
  '/images/products/dell-ultrasharp-27-4k-u2723qe.svg',
  '/images/products/lg-ultragear-27-qhd-180hz.svg',
  '/images/products/garmin-forerunner-265-amoled.svg',
  '/images/products/apple-watch-series-10-46mm.svg',
  '/images/products/dyson-v12-detect-slim-absolute.svg',
  '/images/products/breville-barista-express-espresso.svg',
  '/images/products/nintendo-switch-oled-white.svg',
  '/images/products/sony-playstation-5-slim-disc.svg',
  '/images/products/anker-prime-27650-power-bank.svg',
  '/images/products/philips-airfryer-xxl-connected.svg',
  '/images/products/fallback-audio.svg',
  '/images/products/fallback-phone.svg',
  '/images/products/fallback-laptop.svg',
  '/images/products/fallback-monitor.svg',
  '/images/products/fallback-watch.svg',
  '/images/products/fallback-home.svg',
  '/images/products/fallback-box.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.all(
        APP_SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' }))
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, API_CACHE, MEDIA_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (!validCaches.has(key)) {
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

function isStaticAsset(pathname) {
  return (
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname === '/manifest.json' ||
    pathname.startsWith('/css/') ||
    pathname.startsWith('/js/') ||
    pathname.startsWith('/vendor/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/screenshots/') ||
    pathname.startsWith('/images/')
  );
}

async function cacheFirstShell(request) {
  const cached = await caches.match(request, { ignoreSearch: request.mode === 'navigate' });
  if (cached) {
    return cached;
  }

  try {
    const networkRes = await fetch(request);
    if (networkRes && networkRes.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, networkRes.clone());
    }
    return networkRes;
  } catch {
    if (request.mode === 'navigate') {
      const shell = await caches.match('/index.html');
      if (shell) return shell;
    }
    return new Response('Offline — asset not cached.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
}

async function networkFirstApi(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const networkRes = await fetch(request);
    if (networkRes && networkRes.ok) {
      cache.put(request, networkRes.clone());
    }
    return networkRes;
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-PriceTrail-Cache', 'HIT');
      const body = await cached.blob();
      return new Response(body, {
        status: cached.status,
        statusText: cached.statusText,
        headers
      });
    }
    return new Response(
      JSON.stringify({
        offline: true,
        error: 'You are offline and this endpoint has not been cached yet.'
      }),
      {
        status: 503,
        headers: {
          'Content-Type': 'application/json',
          'X-PriceTrail-Cache': 'MISS'
        }
      }
    );
  }
}

async function cacheFirstExternalImage(request) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const networkRes = await fetch(request);
    if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
      cache.put(request, networkRes.clone());
    }
    return networkRes;
  } catch {
    const fallback = await caches.match('/images/products/fallback-box.svg');
    return (
      fallback ||
      new Response('', { status: 503, statusText: 'Offline image unavailable' })
    );
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-HTTP(S) schemes (e.g., chrome-extension://)
  if (!url.protocol.startsWith('http')) return;

  // Handle cross-origin product images gracefully for offline mode
  if (url.origin !== self.location.origin) {
    if (request.destination === 'image') {
      event.respondWith(cacheFirstExternalImage(request));
    }
    return;
  }

  // API requests
  if (url.pathname.startsWith('/api/')) {
    if (request.method === 'GET') {
      event.respondWith(networkFirstApi(request));
    } else {
      event.respondWith(
        fetch(request).catch(
          () =>
            new Response(
              JSON.stringify({
                offline: true,
                error: 'Offline mode active — saved locally and queued for sync.'
              }),
              {
                status: 503,
                headers: { 'Content-Type': 'application/json' }
              }
            )
        )
      );
    }
    return;
  }

  // Navigations and App Shell static assets -> Cache-First
  if (request.mode === 'navigate' || isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirstShell(request));
  }
});

// Web Push Notification handler
self.addEventListener('push', (event) => {
  let payload = {
    title: 'PriceTrail Price Alert',
    body: 'A product on your watchlist reached your target price.',
    url: '/#/alerts',
    tag: 'pricetrail-alert'
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: payload.tag || 'pricetrail-alert',
      renotify: true,
      data: {
        url: payload.url || '/#/alerts'
      },
      actions: [
        { action: 'open', title: 'View deal' },
        { action: 'dismiss', title: 'Dismiss' }
      ]
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetUrl =
    (event.notification.data && event.notification.data.url) || '/#/alerts';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

// Background Sync API — replays queued Watchlist/Alert edits even if the tab closed offline
function openSwIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGetAll(db, storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function idbGet(db, storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

function idbDelete(db, storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function replayOfflineQueueInSw() {
  const db = await openSwIdb();
  const tokenRec = await idbGet(db, 'meta', 'authToken');
  const token = tokenRec && tokenRec.value;
  if (!token) return 0;

  const queue = await idbGetAll(db, 'syncQueue');
  let synced = 0;

  for (const op of queue) {
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };

    let url = '';
    let method = 'POST';
    let body = null;

    if (op.type === 'WATCHLIST_ADD' || op.type === 'WATCHLIST_UPDATE') {
      url = '/api/watchlist';
      method = 'POST';
      body = JSON.stringify({
        productId: op.payload.productId,
        productSlug: op.payload.productSlug,
        notes: op.payload.notes || '',
        targetPrice: op.payload.targetPrice ?? null
      });
    } else if (op.type === 'WATCHLIST_REMOVE') {
      const targetId = String(op.payload.id || '').startsWith('offline-')
        ? op.payload.productId || op.payload.productSlug
        : op.payload.id;
      url = `/api/watchlist/${targetId}`;
      method = 'DELETE';
    } else if (op.type === 'ALERT_SAVE') {
      url = '/api/alerts';
      method = 'POST';
      body = JSON.stringify({
        productId: op.payload.productId,
        productSlug: op.payload.productSlug,
        targetPrice: op.payload.targetPrice
      });
    } else if (op.type === 'ALERT_DELETE') {
      const targetId = String(op.payload.id || '').startsWith('offline-')
        ? op.payload.productId
        : op.payload.id;
      url = `/api/alerts/${targetId}`;
      method = 'DELETE';
    } else {
      await idbDelete(db, 'syncQueue', op.queueId);
      continue;
    }

    const res = await fetch(url, { method, headers, body: body || undefined });
    if (res.ok || res.status === 404 || (res.status >= 400 && res.status < 500)) {
      await idbDelete(db, 'syncQueue', op.queueId);
      if (res.ok) synced += 1;
    } else {
      throw new Error(`Sync failed with HTTP ${res.status}`);
    }
  }

  if (synced > 0) {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      client.postMessage({ type: 'BACKGROUND_SYNC_DONE', synced });
    }
  }

  return synced;
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'pricetrail-sync') {
    event.waitUntil(replayOfflineQueueInSw());
  }
});

// Client <-> Service Worker control channel
self.addEventListener('message', (event) => {
  const data = event.data || {};

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'WARM_API_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(API_CACHE).then(async (cache) => {
        for (const url of data.urls) {
          try {
            const res = await fetch(url);
            if (res.ok) await cache.put(url, res);
          } catch {
            // Skip unreachable URLs while warming
          }
        }
      })
    );
    return;
  }

  if (data.type === 'GET_CACHE_STATS' && event.ports && event.ports[0]) {
    event.waitUntil(
      (async () => {
        const [shellCache, apiCache, mediaCache] = await Promise.all([
          caches.open(SHELL_CACHE),
          caches.open(API_CACHE),
          caches.open(MEDIA_CACHE)
        ]);
        const [shellKeys, apiKeys, mediaKeys] = await Promise.all([
          shellCache.keys(),
          apiCache.keys(),
          mediaCache.keys()
        ]);
        event.ports[0].postMessage({
          version: SW_VERSION,
          shellCount: shellKeys.length,
          apiCount: apiKeys.length,
          mediaCount: mediaKeys.length,
          totalCached: shellKeys.length + apiKeys.length + mediaKeys.length
        });
      })()
    );
  }
});

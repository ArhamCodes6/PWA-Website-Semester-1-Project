/**
 * IndexedDB storage layer for offline-first PriceTrail PWA.
 * Stores catalog products, 30/60/90-day price histories, user watchlist,
 * price alerts, metadata, and an offline mutation sync queue.
 */
const DB_NAME = 'pricetrail-offline-db';
const DB_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('products')) {
        db.createObjectStore('products', { keyPath: 'slug' });
      }
      if (!db.objectStoreNames.contains('histories')) {
        db.createObjectStore('histories', { keyPath: 'slug' });
      }
      if (!db.objectStoreNames.contains('watchlist')) {
        db.createObjectStore('watchlist', { keyPath: '_id' });
      }
      if (!db.objectStoreNames.contains('alerts')) {
        db.createObjectStore('alerts', { keyPath: '_id' });
      }
      if (!db.objectStoreNames.contains('syncQueue')) {
        db.createObjectStore('syncQueue', { keyPath: 'queueId', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

async function runTx(storeName, mode, operation) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = operation(store);

    tx.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getAllRecords(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function getRecord(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function putRecord(storeName, value) {
  return runTx(storeName, 'readwrite', (store) => store.put(value));
}

export async function deleteRecord(storeName, key) {
  return runTx(storeName, 'readwrite', (store) => store.delete(key));
}

export async function replaceStore(storeName, items) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve(items.length);
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearStore(storeName) {
  return runTx(storeName, 'readwrite', (store) => store.clear());
}

export async function enqueueMutation(action) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('syncQueue', 'readwrite');
    const req = tx.objectStore('syncQueue').add({
      ...action,
      createdAt: new Date().toISOString()
    });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getStorageSummary() {
  const [products, histories, watchlist, alerts, syncQueue] = await Promise.all([
    getAllRecords('products'),
    getAllRecords('histories'),
    getAllRecords('watchlist'),
    getAllRecords('alerts'),
    getAllRecords('syncQueue')
  ]);

  return {
    products: products.length,
    histories: histories.length,
    watchlist: watchlist.length,
    alerts: alerts.length,
    pendingSync: syncQueue.length
  };
}

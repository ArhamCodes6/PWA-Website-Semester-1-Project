import { fetchProductDetail, fetchVapidPublicKey, savePushSubscription } from './api.js';

let swRegistration = null;
let deferredInstallPrompt = null;

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export async function registerServiceWorker({ onUpdateReady, onBackgroundSync } = {}) {
  if (!('serviceWorker' in navigator)) {
    return null;
  }

  try {
    swRegistration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });

    swRegistration.addEventListener('updatefound', () => {
      const installing = swRegistration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          if (onUpdateReady) onUpdateReady(swRegistration);
        }
      });
    });

    if (onBackgroundSync) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'BACKGROUND_SYNC_DONE') {
          onBackgroundSync(event.data);
        }
      });
    }

    return swRegistration;
  } catch (err) {
    console.warn('[PriceTrail PWA] Service Worker registration failed:', err);
    return null;
  }
}

export async function registerBackgroundSync(tag = 'pricetrail-sync') {
  if (!('serviceWorker' in navigator) || !('SyncManager' in window)) {
    return false;
  }
  try {
    const reg = swRegistration || (await navigator.serviceWorker.ready);
    if (reg && reg.sync) {
      await reg.sync.register(tag);
      return true;
    }
  } catch {
    // Background Sync may be disabled in private browsing
  }
  return false;
}

export function initInstallPrompt(installButton, onInstalled) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (installButton) installButton.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (installButton) installButton.hidden = true;
    if (onInstalled) onInstalled();
  });

  if (installButton) {
    installButton.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installButton.hidden = true;
      if (outcome === 'accepted' && onInstalled) onInstalled();
    });
  }
}

export function isStandaloneMode() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export async function getSwStatusAndStats() {
  if (!('serviceWorker' in navigator)) {
    return {
      supported: false,
      state: 'unsupported',
      backgroundSyncSupported: false,
      cacheStats: null
    };
  }

  const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/'));
  const activeWorker = (reg && reg.active) || navigator.serviceWorker.controller;
  const backgroundSyncSupported = 'SyncManager' in window;

  if (!activeWorker) {
    return {
      supported: true,
      state: 'registering',
      backgroundSyncSupported,
      cacheStats: null
    };
  }

  const cacheStats = await new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 1500);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(e.data);
    };
    activeWorker.postMessage({ type: 'GET_CACHE_STATS' }, [channel.port2]);
  });

  return {
    supported: true,
    state: activeWorker.state || 'activated',
    controlling: Boolean(navigator.serviceWorker.controller),
    scope: reg ? reg.scope : '/',
    backgroundSyncSupported,
    cacheStats
  };
}

export async function enablePushAlerts() {
  if (!('Notification' in window)) {
    return { supported: false, status: 'unsupported', message: 'Browser does not support notifications.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      supported: true,
      status: permission,
      message: 'Notification permission was not granted.'
    };
  }

  try {
    const reg = swRegistration || (await navigator.serviceWorker.ready);
    if (reg && 'pushManager' in reg) {
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const publicKey = await fetchVapidPublicKey();
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey)
        });
      }
      await savePushSubscription(sub.toJSON());
      return {
        supported: true,
        status: 'subscribed',
        message: 'Web Push alerts enabled on this device.'
      };
    }
  } catch (err) {
    console.info('[PriceTrail PWA] PushManager unavailable, using local Notification API fallback:', err.message);
  }

  return {
    supported: true,
    status: 'local-notifications',
    message: 'Browser price alerts enabled.'
  };
}

export async function showBrowserNotification(title, body, url = '/#/alerts') {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return false;
  }

  try {
    const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/'));
    if (reg && reg.showNotification) {
      await reg.showNotification(title, {
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: `pricetrail-${Date.now()}`,
        data: { url }
      });
      return true;
    }
  } catch {
    // fallback to window Notification
  }

  try {
    new Notification(title, { body, icon: '/icons/icon-192.png' });
    return true;
  } catch {
    return false;
  }
}

export async function precacheCatalogForAirplaneMode(products, { maxCount = 28 } = {}) {
  if (!navigator.onLine || !Array.isArray(products) || products.length === 0) {
    return 0;
  }

  const subset = products.slice(0, maxCount);
  let cachedCount = 0;

  for (let i = 0; i < subset.length; i += 4) {
    const batch = subset.slice(i, i + 4);
    const results = await Promise.allSettled(
      batch.map((p) => fetchProductDetail(p.slug))
    );
    cachedCount += results.filter((r) => r.status === 'fulfilled').length;
  }

  const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/'));
  const worker = (reg && reg.active) || navigator.serviceWorker.controller;
  if (worker) {
    worker.postMessage({
      type: 'WARM_API_URLS',
      urls: ['/api/products', '/api/products/meta', '/api/health']
    });
  }

  return cachedCount;
}

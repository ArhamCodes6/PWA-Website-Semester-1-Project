import {
  addToWatchlist,
  clearSession,
  deletePriceAlert,
  fetchAlerts,
  fetchCatalogMeta,
  fetchHealth,
  fetchProductDetail,
  fetchProducts,
  fetchWatchlist,
  flushOfflineSyncQueue,
  getStoredCurrency,
  getStoredUser,
  login,
  loginDemo,
  register,
  removeWatchlistItem,
  runLivePriceCheck,
  savePriceAlert,
  simulateAlertDrop,
  triggerExternalSync,
  triggerServerTestPush,
  updatePriceAlert,
  updateUserCurrency,
  updateWatchlistItem,
  verifySession
} from './api.js';
import { getStorageSummary } from './db.js';
import {
  destroyChart,
  renderPriceHistoryChart,
  renderSpotlightSparkline
} from './charts.js';
import {
  enablePushAlerts,
  getSwStatusAndStats,
  initInstallPrompt,
  isStandaloneMode,
  precacheCatalogForAirplaneMode,
  registerServiceWorker,
  showBrowserNotification
} from './pwa.js';

const state = {
  user: getStoredUser(),
  currency: getStoredCurrency(),
  isOnline: navigator.onLine,
  usingCachedData: false,
  pendingSyncCount: 0,
  route: 'discover',
  routeParam: '',
  meta: {
    categories: ['Audio', 'Gaming', 'Home', 'Laptops', 'Monitors', 'Phones', 'Wearables'],
    retailers: ['Amazon.ae', 'Carrefour UAE', 'Jumbo', 'Noon', 'Sharaf DG', 'Virgin Megastore'],
    hybrid: { status: 'idle', externalCount: 0 }
  },
  filters: {
    q: '',
    category: 'All',
    retailer: 'All',
    source: 'all',
    verdict: 'all',
    minPrice: '',
    maxPrice: '',
    sort: 'popularity'
  },
  mobileFiltersOpen: false,
  allProducts: [],
  products: [],
  spotlightMode: 'low', // 'low' | 'inflated'
  detailData: null,
  detailRange: '90',
  showRetailerLines: false,
  watchlist: [],
  alerts: [],
  authMode: 'login',
  hasPrewarmedOffline: false
};

const els = {
  main: document.getElementById('app-main'),
  searchForm: document.getElementById('global-search-form'),
  searchInput: document.getElementById('global-search-input'),
  navLinks: document.querySelectorAll('.nav-pill'),
  navWatchCount: document.getElementById('nav-watchlist-count'),
  navAlertsCount: document.getElementById('nav-alerts-count'),
  connBtn: document.getElementById('btn-offline-diagnostics'),
  connDot: document.getElementById('conn-dot'),
  connLabel: document.getElementById('conn-label'),
  offlineRibbon: document.getElementById('offline-ribbon'),
  offlineRibbonTitle: document.getElementById('offline-ribbon-title'),
  offlineRibbonDetail: document.getElementById('offline-ribbon-detail'),
  btnRibbonSync: document.getElementById('btn-ribbon-sync'),
  btnRibbonDiag: document.getElementById('btn-ribbon-diagnostics'),
  btnFooterDiag: document.getElementById('btn-footer-diagnostics'),
  btnInstall: document.getElementById('btn-install-pwa'),
  btnAccount: document.getElementById('btn-account'),
  authModal: document.getElementById('auth-modal'),
  authTitle: document.getElementById('auth-modal-title'),
  authTabs: document.querySelectorAll('.auth-tab'),
  authForm: document.getElementById('auth-form'),
  authNameField: document.getElementById('auth-name-field'),
  authName: document.getElementById('auth-name'),
  authEmail: document.getElementById('auth-email'),
  authPassword: document.getElementById('auth-password'),
  authError: document.getElementById('auth-error'),
  authSubmitBtn: document.getElementById('auth-submit-btn'),
  btnDemoLogin: document.getElementById('btn-demo-login'),
  profileModal: document.getElementById('profile-modal'),
  profileEmailSub: document.getElementById('profile-email-sub'),
  profileSummary: document.getElementById('profile-summary'),
  btnProfilePush: document.getElementById('btn-profile-push'),
  btnProfileDiag: document.getElementById('btn-profile-diagnostics'),
  btnSignOut: document.getElementById('btn-sign-out'),
  diagModal: document.getElementById('diagnostics-modal'),
  diagBody: document.getElementById('diagnostics-body'),
  btnPrecacheAll: document.getElementById('btn-precache-all'),
  btnSyncQueueNow: document.getElementById('btn-sync-queue-now'),
  toastRegion: document.getElementById('toast-region')
};

/* ---------------- Formatting & Safety Helpers ---------------- */
function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeExternalUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    // invalid URL
  }
  return '#';
}

const USD_RATE = 3.67;

function formatAed(amount) {
  const num = Number(amount);
  if (Number.isNaN(num)) return state.currency === 'USD' ? '$0' : 'AED 0';
  if (state.currency === 'USD') {
    return `$${Math.round(num / USD_RATE).toLocaleString()}`;
  }
  return `AED ${Math.round(num).toLocaleString()}`;
}

function toDisplayAmount(aedAmount) {
  if (aedAmount === '' || aedAmount === null || aedAmount === undefined) return '';
  const num = Number(aedAmount);
  if (Number.isNaN(num)) return '';
  return state.currency === 'USD' ? Math.round(num / USD_RATE) : Math.round(num);
}

function fromDisplayAmount(inputAmount) {
  if (inputAmount === '' || inputAmount === null || inputAmount === undefined) return null;
  const num = Number(inputAmount);
  if (Number.isNaN(num) || num < 0) return null;
  return state.currency === 'USD' ? Math.round(num * USD_RATE) : Math.round(num);
}

function localizeCurrencyText(text) {
  const str = String(text ?? '');
  if (state.currency !== 'USD') return str;
  return str.replace(/AED\s*([\d,]+(?:\.\d+)?)/g, (_match, rawNum) => {
    const aed = Number(rawNum.replace(/,/g, ''));
    if (Number.isNaN(aed)) return _match;
    return `$${Math.round(aed / USD_RATE).toLocaleString()}`;
  });
}

function formatPriceParts(amount) {
  const num = Number(amount) || 0;
  if (state.currency === 'USD') {
    return { symbol: '$', value: Math.round(num / USD_RATE).toLocaleString() };
  }
  return { symbol: 'AED', value: Math.round(num).toLocaleString() };
}

function syncCurrencyButtons() {
  document.querySelectorAll('[data-currency-choice]').forEach((btn) => {
    const active = btn.dataset.currencyChoice === state.currency;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function formatDateTime(iso) {
  if (!iso) return 'Recently';
  try {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Recently';
  }
}

function verdictMeta(verdict) {
  switch (verdict) {
    case 'genuine-low':
      return {
        label: 'Genuine 90-day low',
        short: '90-day low',
        cls: 'badge-genuine-low'
      };
    case 'good-value':
      return {
        label: 'Below 90-day average',
        short: 'Good value',
        cls: 'badge-good-value'
      };
    case 'inflated-discount':
      return {
        label: 'Inflated discount warning',
        short: 'Inflated discount',
        cls: 'badge-inflated-discount'
      };
    default:
      return {
        label: 'Typical market price',
        short: 'Fair price',
        cls: 'badge-fair-price'
      };
  }
}

function showToast(message, variant = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${variant === 'success' ? 'is-success' : variant === 'warn' ? 'is-warn' : ''}`;
  toast.textContent = message;
  els.toastRegion.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4200);
}

/* ---------------- Connection, Badges & Account Chrome ---------------- */
async function refreshConnectionUi() {
  const summary = await getStorageSummary().catch(() => ({ pendingSync: 0 }));
  state.pendingSyncCount = summary.pendingSync || 0;

  const isOffline = !navigator.onLine || state.usingCachedData;
  els.connBtn.classList.toggle('is-offline', isOffline);
  els.connBtn.classList.toggle('is-pending', !isOffline && state.pendingSyncCount > 0);

  if (!navigator.onLine) {
    els.connLabel.textContent = 'Offline mode';
  } else if (state.usingCachedData) {
    els.connLabel.textContent = 'Cached data';
  } else if (state.pendingSyncCount > 0) {
    els.connLabel.textContent = `Sync (${state.pendingSyncCount})`;
  } else {
    els.connLabel.textContent = 'Online';
  }

  if (isOffline) {
    els.offlineRibbon.hidden = false;
    els.offlineRibbonTitle.textContent = !navigator.onLine
      ? 'Offline mode active'
      : 'Showing cached data';
    els.offlineRibbonDetail.textContent =
      state.pendingSyncCount > 0
        ? `Serving catalog and charts from Service Worker and IndexedDB. ${state.pendingSyncCount} local edit(s) queued to sync when reconnected.`
        : 'Serving saved catalog, multi-store comparisons, and price charts via Service Worker and IndexedDB.';
    els.btnRibbonSync.hidden = !navigator.onLine || state.pendingSyncCount === 0;
  } else if (state.pendingSyncCount > 0) {
    els.offlineRibbon.hidden = false;
    els.offlineRibbonTitle.textContent = 'Pending offline edits';
    els.offlineRibbonDetail.textContent = `${state.pendingSyncCount} change(s) saved while offline are ready to sync to MongoDB.`;
    els.btnRibbonSync.hidden = false;
  } else {
    els.offlineRibbon.hidden = true;
  }
}

function updateNavChrome() {
  els.navLinks.forEach((link) => {
    const activeRoute = state.route === 'product' ? 'discover' : state.route;
    link.classList.toggle('is-active', link.dataset.route === activeRoute);
  });

  if (state.user && state.watchlist.length > 0) {
    els.navWatchCount.hidden = false;
    els.navWatchCount.textContent = String(state.watchlist.length);
  } else {
    els.navWatchCount.hidden = true;
  }

  const triggeredCount = state.alerts.filter((a) => a.status === 'triggered').length;
  if (state.user && triggeredCount > 0) {
    els.navAlertsCount.hidden = false;
    els.navAlertsCount.textContent = String(triggeredCount);
  } else {
    els.navAlertsCount.hidden = true;
  }

  if (state.user) {
    const firstName = String(state.user.name || 'Account').split(' ')[0];
    els.btnAccount.textContent = firstName;
  } else {
    els.btnAccount.textContent = 'Sign in';
  }
}

/* ---------------- Data Loaders ---------------- */
async function loadUserPrivateData() {
  if (!state.user) {
    state.watchlist = [];
    state.alerts = [];
    updateNavChrome();
    return;
  }

  const [wRes, aRes] = await Promise.all([
    fetchWatchlist().catch(() => ({ items: [], offline: true })),
    fetchAlerts().catch(() => ({ alerts: [], offline: true }))
  ]);

  state.watchlist = wRes.items || [];
  state.alerts = aRes.alerts || [];
  if (wRes.offline || aRes.offline) {
    state.usingCachedData = true;
  }
  updateNavChrome();
  await refreshConnectionUi();
}

async function loadCatalog() {
  const [metaRes, listRes] = await Promise.all([
    fetchCatalogMeta(),
    fetchProducts(state.filters)
  ]);

  if (metaRes.meta) state.meta = metaRes.meta;
  state.products = listRes.products || [];
  if (
    !state.filters.q &&
    state.filters.category === 'All' &&
    state.filters.retailer === 'All' &&
    state.filters.source === 'all' &&
    state.filters.verdict === 'all' &&
    !state.filters.minPrice &&
    !state.filters.maxPrice
  ) {
    state.allProducts = [...state.products];
  } else if (state.allProducts.length === 0) {
    const unfiltered = await fetchProducts({ sort: 'popularity' });
    state.allProducts = unfiltered.products || [];
  }

  state.usingCachedData = Boolean(listRes.offline || metaRes.offline || !navigator.onLine);
  await refreshConnectionUi();

  // Silently pre-warm product details & 90-day charts so Airplane Mode works on every product immediately
  if (!state.hasPrewarmedOffline && navigator.onLine && state.allProducts.length > 0) {
    state.hasPrewarmedOffline = true;
    setTimeout(() => {
      precacheCatalogForAirplaneMode(state.allProducts).catch(() => {});
    }, 1200);
  }
}

/* ---------------- Router ---------------- */
function parseHash() {
  const hash = (window.location.hash || '#/discover').replace(/^#\/?/, '');
  const [segment, ...rest] = hash.split('/');
  if (segment === 'product' && rest.length > 0) {
    return { route: 'product', param: decodeURIComponent(rest.join('/')) };
  }
  if (segment === 'watchlist') return { route: 'watchlist', param: '' };
  if (segment === 'alerts') return { route: 'alerts', param: '' };
  return { route: 'discover', param: '' };
}

function navigate(hash) {
  if (window.location.hash === hash) {
    handleRouteChange();
  } else {
    window.location.hash = hash;
  }
}

async function handleRouteChange() {
  destroyChart('product-history-chart');
  destroyChart('spotlight-sparkline');

  const { route, param } = parseHash();
  state.route = route;
  state.routeParam = param;
  updateNavChrome();

  if (route === 'product' && param) {
    await renderProductDetailView(param);
  } else if (route === 'watchlist') {
    await renderWatchlistView();
  } else if (route === 'alerts') {
    await renderAlertsView();
  } else {
    await renderDiscoverView();
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
}

/* ---------------- View 1: Discover & Filter Workspace ---------------- */
function pickSpotlightProduct(mode) {
  const pool = state.allProducts.length ? state.allProducts : state.products;
  if (mode === 'inflated') {
    return (
      pool.find((p) => p.dealVerdict === 'inflated-discount') ||
      pool[0] ||
      null
    );
  }
  return (
    pool.find((p) => p.dealVerdict === 'genuine-low') ||
    pool[0] ||
    null
  );
}

function isProductWatched(productId) {
  return state.watchlist.some(
    (item) => item.product && String(item.product._id) === String(productId)
  );
}

function findWatchItemByProduct(productId) {
  return state.watchlist.find(
    (item) => item.product && String(item.product._id) === String(productId)
  );
}

function findAlertByProduct(productId) {
  return state.alerts.find(
    (a) => a.product && String(a.product._id) === String(productId)
  );
}

async function renderDiscoverView() {
  await loadCatalog();

  const spotlight = pickSpotlightProduct(state.spotlightMode);
  const categories = ['All', ...(state.meta.categories || [])];
  const retailers = ['All', ...(state.meta.retailers || [])];
  const hybrid = state.meta.hybrid || {};

  const heroSpotlightHtml = spotlight
    ? (() => {
        const vm = verdictMeta(spotlight.dealVerdict);
        return `
        <aside class="spotlight-card" aria-label="Deal reality check">
          <div class="spotlight-head">
            <span class="badge ${vm.cls}">${escapeHtml(vm.label)}</span>
            <div class="spotlight-tabs" role="tablist" aria-label="Spotlight examples">
              <button type="button" class="spotlight-tab ${state.spotlightMode === 'low' ? 'is-active' : ''}" data-spotlight="low">
                Real low
              </button>
              <button type="button" class="spotlight-tab ${state.spotlightMode === 'inflated' ? 'is-active' : ''}" data-spotlight="inflated">
                Fake sale trap
              </button>
            </div>
          </div>

          <div class="spotlight-main">
            <div>
              <span class="muted" style="font-size:0.8rem;">${escapeHtml(spotlight.brand)}</span>
              <h2 class="spotlight-title">${escapeHtml(spotlight.name)}</h2>
            </div>
            <div class="spotlight-price-col">
              <div class="spotlight-price">${formatAed(spotlight.currentBestPrice)}</div>
              <div class="spotlight-store">Lowest at ${escapeHtml(spotlight.bestRetailer)}</div>
            </div>
          </div>

          <div class="spotlight-chart-wrap">
            <canvas id="spotlight-sparkline" aria-label="90-day price trend sparkline"></canvas>
          </div>

          <div class="spotlight-foot">
            <span class="spotlight-note">${escapeHtml(localizeCurrencyText(spotlight.dealVerdictNote))}</span>
            <a href="#/product/${encodeURIComponent(spotlight.slug)}" class="btn btn-outline btn-xs">
              Inspect chart
            </a>
          </div>
        </aside>`;
      })()
    : '';

  const cardsHtml =
    state.products.length > 0
      ? state.products
          .map((p) => {
            const vm = verdictMeta(p.dealVerdict);
            const watched = isProductWatched(p._id);
            const isExt = p.source === 'external-api';
            const fallbackPath = `/images/products/fallback-${escapeHtml(p.fallbackIcon || 'box')}.svg`;
            const deltaText =
              p.realDiscountPct > 0
                ? `${p.realDiscountPct}% below 90d avg`
                : p.realDiscountPct < 0
                ? `${Math.abs(p.realDiscountPct)}% above 90d avg`
                : 'Matches 90d average';
            const deltaClass =
              p.realDiscountPct >= 6
                ? 'is-good'
                : p.realDiscountPct <= -4 || p.dealVerdict === 'inflated-discount'
                ? 'is-warn'
                : '';

            return `
            <article class="product-card" data-slug="${escapeHtml(p.slug)}">
              <div class="product-visual" data-open-product="${escapeHtml(p.slug)}">
                <img
                  src="${escapeHtml(p.imageUrl)}"
                  alt="${escapeHtml(p.name)}"
                  loading="lazy"
                  class="${isExt ? 'is-external-photo' : ''}"
                  data-fallback="${fallbackPath}"
                />
                <div class="visual-badges">
                  <span class="badge ${vm.cls}">${escapeHtml(vm.short)}</span>
                  ${isExt ? '<span class="badge badge-source">Live API</span>' : ''}
                </div>
              </div>
              <div class="product-body">
                <div>
                  <div class="product-meta-row">
                    <span>${escapeHtml(p.brand)}</span>
                    <span>${escapeHtml(p.category)}</span>
                  </div>
                  <h3 class="product-name" data-open-product="${escapeHtml(p.slug)}">
                    ${escapeHtml(p.name)}
                  </h3>
                </div>

                <div class="price-block">
                  <div>
                    <div class="price-now">
                      <span class="price-currency">${escapeHtml(formatPriceParts(p.currentBestPrice).symbol)}</span>${escapeHtml(formatPriceParts(p.currentBestPrice).value)}
                    </div>
                    ${
                      p.listedOriginalPrice > p.currentBestPrice
                        ? `<div class="price-was">Retailer was ${formatAed(p.listedOriginalPrice)}</div>`
                        : ''
                    }
                  </div>
                  <div class="price-delta ${deltaClass}">${escapeHtml(deltaText)}</div>
                </div>

                <div class="store-summary">
                  <span>Best at <strong>${escapeHtml(p.bestRetailer)}</strong></span>
                  <span>${(p.retailers || []).length} stores</span>
                </div>

                <div class="card-actions">
                  <a href="#/product/${encodeURIComponent(p.slug)}" class="btn btn-cobalt btn-sm">
                    Compare prices
                  </a>
                  <button
                    type="button"
                    class="btn btn-outline btn-sm btn-watch-toggle ${watched ? 'is-watched' : ''}"
                    data-quick-watch="${escapeHtml(p.slug)}"
                    aria-pressed="${watched ? 'true' : 'false'}"
                  >
                    ${watched ? 'Watching' : 'Watch'}
                  </button>
                </div>
              </div>
            </article>`;
          })
          .join('')
      : `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h2>No products match those filters</h2>
          <p>Broaden your search term, adjust the AED price range, or reset the active filters.</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-cobalt btn-sm" id="btn-empty-reset">
              Reset all filters
            </button>
          </div>
        </div>`;

  els.main.innerHTML = `
    <section class="discover-hero">
      <div class="hero-copy">
        <div>
          <h1 class="hero-headline">See what it actually costs before you buy.</h1>
          <p class="hero-lead">
            Compare live store prices across UAE retailers and external product feeds against 90-day price history so fake crossed-out sales never fool you.
          </p>
        </div>

        <div class="quick-chip-group">
          <div class="chip-row" aria-label="Filter by category">
            ${categories
              .map(
                (cat) => `
              <button type="button" class="chip ${state.filters.category === cat ? 'is-active' : ''}" data-cat-chip="${escapeHtml(cat)}">
                ${escapeHtml(cat)}
              </button>`
              )
              .join('')}
          </div>
          <div class="chip-row" aria-label="Filter by deal verdict">
            <button type="button" class="chip ${state.filters.verdict === 'all' ? 'is-active' : ''}" data-verdict-chip="all">
              All deals
            </button>
            <button type="button" class="chip chip-verdict-low ${state.filters.verdict === 'genuine-low' ? 'is-active' : ''}" data-verdict-chip="genuine-low">
              Genuine 90-day lows
            </button>
            <button type="button" class="chip chip-verdict-warn ${state.filters.verdict === 'inflated-discount' ? 'is-active' : ''}" data-verdict-chip="inflated-discount">
              Inflated discount traps
            </button>
          </div>
        </div>
      </div>

      ${heroSpotlightHtml}
    </section>

    <section class="catalog-layout" aria-label="Product catalog">
      <aside class="filter-panel ${state.mobileFiltersOpen ? 'is-open-mobile' : ''}" id="filter-panel">
        <div class="filter-panel-head">
          <h2>Filter ledger</h2>
          <button type="button" class="btn btn-ghost btn-xs" id="btn-reset-filters">Reset</button>
        </div>

        <div class="filter-group">
          <label for="filter-category">Category</label>
          <select id="filter-category">
            ${categories
              .map(
                (c) =>
                  `<option value="${escapeHtml(c)}" ${state.filters.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="filter-group">
          <label for="filter-retailer">Retailer</label>
          <select id="filter-retailer">
            ${retailers
              .map(
                (r) =>
                  `<option value="${escapeHtml(r)}" ${state.filters.retailer === r ? 'selected' : ''}>${escapeHtml(r)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="filter-group">
          <label>Price range (${escapeHtml(state.currency)})</label>
          <div class="price-range-row">
            <input type="number" id="filter-min-price" placeholder="Min" min="0" value="${escapeHtml(toDisplayAmount(state.filters.minPrice))}" />
            <input type="number" id="filter-max-price" placeholder="Max" min="0" value="${escapeHtml(toDisplayAmount(state.filters.maxPrice))}" />
          </div>
        </div>

        <div class="filter-group">
          <label for="filter-source">Data source (Hybrid layer)</label>
          <select id="filter-source">
            <option value="all" ${state.filters.source === 'all' ? 'selected' : ''}>All unified sources</option>
            <option value="local-dataset" ${state.filters.source === 'local-dataset' ? 'selected' : ''}>Curated local dataset</option>
            <option value="external-api" ${state.filters.source === 'external-api' ? 'selected' : ''}>Live external API</option>
          </select>
        </div>

        <button type="button" class="btn btn-ink btn-sm btn-block" id="btn-apply-price">
          Apply filters
        </button>

        <div class="filter-divider"></div>

        <div class="hybrid-box">
          <strong>Hybrid data layer</strong>
          <span class="muted">
            Status: ${escapeHtml(hybrid.status || 'active')} (${Number(hybrid.externalCount || 0)} external API items merged)
          </span>
          <button type="button" class="btn btn-outline btn-xs" id="btn-sync-external" ${!navigator.onLine ? 'disabled' : ''}>
            Refresh external API
          </button>
        </div>
      </aside>

      <div>
        <div class="catalog-toolbar">
          <div class="catalog-count">
            Showing <strong>${state.products.length}</strong> ${state.products.length === 1 ? 'product' : 'products'}
            ${state.filters.q ? `matching "${escapeHtml(state.filters.q)}"` : ''}
          </div>
          <div class="toolbar-controls">
            <button type="button" class="btn btn-outline btn-sm mobile-filter-btn" id="btn-toggle-mobile-filters">
              ${state.mobileFiltersOpen ? 'Hide filters' : 'Filters'}
            </button>
            <label for="sort-select" class="skip-link">Sort products</label>
            <select id="sort-select" class="sort-select" aria-label="Sort products">
              <option value="popularity" ${state.filters.sort === 'popularity' ? 'selected' : ''}>Sort: Most popular</option>
              <option value="discount" ${state.filters.sort === 'discount' ? 'selected' : ''}>Sort: Biggest real discount</option>
              <option value="price_asc" ${state.filters.sort === 'price_asc' ? 'selected' : ''}>Sort: Price low to high</option>
              <option value="price_desc" ${state.filters.sort === 'price_desc' ? 'selected' : ''}>Sort: Price high to low</option>
            </select>
          </div>
        </div>

        <div class="product-grid">
          ${cardsHtml}
        </div>
      </div>
    </section>
  `;

  bindDiscoverEvents(spotlight);
}

async function bindDiscoverEvents(spotlight) {
  // Draw spotlight sparkline using real 90-day history
  if (spotlight) {
    try {
      const detail = await fetchProductDetail(spotlight.slug);
      const canvas = document.getElementById('spotlight-sparkline');
      if (canvas && detail.history && detail.history['90']) {
        renderSpotlightSparkline(
          canvas,
          detail.history['90'],
          spotlight.dealVerdict === 'inflated-discount',
          state.currency
        );
      }
    } catch {
      // Ignore sparkline error if uncached
    }
  }

  els.main.querySelectorAll('[data-spotlight]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.spotlightMode = btn.dataset.spotlight;
      renderDiscoverView();
    });
  });

  els.main.querySelectorAll('[data-cat-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filters.category = btn.dataset.catChip;
      renderDiscoverView();
    });
  });

  els.main.querySelectorAll('[data-verdict-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filters.verdict = btn.dataset.verdictChip;
      renderDiscoverView();
    });
  });

  const catSel = document.getElementById('filter-category');
  const retSel = document.getElementById('filter-retailer');
  const srcSel = document.getElementById('filter-source');
  const minInp = document.getElementById('filter-min-price');
  const maxInp = document.getElementById('filter-max-price');
  const sortSel = document.getElementById('sort-select');

  const applyFilters = () => {
    state.filters.category = catSel.value;
    state.filters.retailer = retSel.value;
    state.filters.source = srcSel.value;
    const minVal = minInp.value.trim();
    const maxVal = maxInp.value.trim();
    state.filters.minPrice = minVal === '' ? '' : String(fromDisplayAmount(minVal) ?? '');
    state.filters.maxPrice = maxVal === '' ? '' : String(fromDisplayAmount(maxVal) ?? '');
    renderDiscoverView();
  };

  if (catSel) catSel.addEventListener('change', applyFilters);
  if (retSel) retSel.addEventListener('change', applyFilters);
  if (srcSel) srcSel.addEventListener('change', applyFilters);
  const applyBtn = document.getElementById('btn-apply-price');
  if (applyBtn) applyBtn.addEventListener('click', applyFilters);

  if (sortSel) {
    sortSel.addEventListener('change', () => {
      state.filters.sort = sortSel.value;
      renderDiscoverView();
    });
  }

  const resetFilters = () => {
    state.filters = {
      q: '',
      category: 'All',
      retailer: 'All',
      source: 'all',
      verdict: 'all',
      minPrice: '',
      maxPrice: '',
      sort: 'popularity'
    };
    els.searchInput.value = '';
    renderDiscoverView();
  };

  const resetBtn = document.getElementById('btn-reset-filters');
  if (resetBtn) resetBtn.addEventListener('click', resetFilters);
  const emptyReset = document.getElementById('btn-empty-reset');
  if (emptyReset) emptyReset.addEventListener('click', resetFilters);

  const mobileToggle = document.getElementById('btn-toggle-mobile-filters');
  if (mobileToggle) {
    mobileToggle.addEventListener('click', () => {
      state.mobileFiltersOpen = !state.mobileFiltersOpen;
      const panel = document.getElementById('filter-panel');
      if (panel) panel.classList.toggle('is-open-mobile', state.mobileFiltersOpen);
      mobileToggle.textContent = state.mobileFiltersOpen ? 'Hide filters' : 'Filters';
    });
  }

  const syncExtBtn = document.getElementById('btn-sync-external');
  if (syncExtBtn) {
    syncExtBtn.addEventListener('click', async () => {
      syncExtBtn.disabled = true;
      syncExtBtn.textContent = 'Syncing...';
      try {
        const res = await triggerExternalSync();
        showToast(res.message || 'External catalog refreshed.', 'success');
        await renderDiscoverView();
      } catch (err) {
        showToast(err.message || 'Could not reach external API.', 'warn');
        syncExtBtn.disabled = false;
        syncExtBtn.textContent = 'Refresh external API';
      }
    });
  }

  els.main.querySelectorAll('[data-open-product]').forEach((node) => {
    node.addEventListener('click', () => {
      navigate(`#/product/${encodeURIComponent(node.dataset.openProduct)}`);
    });
  });

  els.main.querySelectorAll('[data-quick-watch]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.user) {
        openAuthModal('Sign in to save items to your private watchlist.');
        return;
      }
      const slug = btn.dataset.quickWatch;
      const product = state.products.find((p) => p.slug === slug);
      if (!product) return;

      const existing = findWatchItemByProduct(product._id);
      btn.disabled = true;
      try {
        if (existing) {
          const res = await removeWatchlistItem(existing);
          state.watchlist = state.watchlist.filter((w) => w._id !== existing._id);
          showToast(
            res.queuedOffline
              ? 'Removed from watchlist (queued for sync).'
              : 'Removed from watchlist.'
          );
        } else {
          const defaultTarget = Math.round(product.currentBestPrice * 0.92);
          const res = await addToWatchlist(product, { targetPrice: defaultTarget });
          state.watchlist = [res.item, ...state.watchlist.filter((w) => w._id !== res.item._id)];
          showToast(
            res.queuedOffline
              ? 'Saved to watchlist offline (will sync when online).'
              : 'Saved to watchlist.',
            'success'
          );
        }
        updateNavChrome();
        await refreshConnectionUi();
        renderDiscoverView();
      } catch (err) {
        showToast(err.message || 'Could not update watchlist.', 'warn');
        btn.disabled = false;
      }
    });
  });
}

/* ---------------- View 2: Product Detail, Multi-Retailer Ledger & 30/60/90d Chart ---------------- */
async function renderProductDetailView(slug) {
  els.main.innerHTML = `
    <div class="initial-loader">
      <div class="loader-bar"></div>
      <p>Loading retailer comparison and 90-day price history...</p>
    </div>`;

  try {
    const { product, history, offline } = await fetchProductDetail(slug);
    state.detailData = { product, history };
    if (offline) state.usingCachedData = true;
    await refreshConnectionUi();

    const vm = verdictMeta(product.dealVerdict);
    const watchItem = findWatchItemByProduct(product._id);
    const alertItem = findAlertByProduct(product._id);
    const activeWindow = history[state.detailRange] || history['90'];
    const sortedRetailers = [...(product.retailers || [])].sort((a, b) => a.price - b.price);
    const bestPrice = sortedRetailers[0] ? sortedRetailers[0].price : product.currentBestPrice;
    const suggestedTarget =
      (alertItem && alertItem.targetPrice) ||
      (watchItem && watchItem.targetPrice) ||
      Math.min(product.low90dPrice, Math.round(product.currentBestPrice * 0.92));

    const isExt = product.source === 'external-api';
    const fallbackPath = `/images/products/fallback-${escapeHtml(product.fallbackIcon || 'box')}.svg`;

    els.main.innerHTML = `
      <div class="detail-topbar">
        <button type="button" class="btn btn-outline btn-sm" id="btn-back-catalog">
          Back to catalog
        </button>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <span class="badge badge-source">
            ${isExt ? 'Source: External API (Normalized)' : 'Source: Curated UAE Dataset'}
          </span>
          <span class="muted" style="font-size:0.82rem;">
            Updated ${escapeHtml(formatDateTime(product.lastPriceSyncAt))}
          </span>
        </div>
      </div>

      <div class="detail-grid">
        <div class="stack-lg">
          <section class="panel stack-md">
            <div class="detail-hero-row">
              <div class="detail-image-frame">
                <img
                  src="${escapeHtml(product.imageUrl)}"
                  alt="${escapeHtml(product.name)}"
                  class="${isExt ? 'is-external-photo' : ''}"
                  data-fallback="${fallbackPath}"
                />
              </div>
              <div>
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  <span class="muted" style="font-size:0.84rem;">${escapeHtml(product.brand)}</span>
                  <span class="badge badge-source">${escapeHtml(product.category)}</span>
                </div>
                <h1 class="detail-title">${escapeHtml(product.name)}</h1>
                <p class="detail-desc">${escapeHtml(product.description)}</p>
                ${
                  (product.specs || []).length
                    ? `<div class="spec-list">${product.specs
                        .map((s) => `<span class="spec-tag">${escapeHtml(s)}</span>`)
                        .join('')}</div>`
                    : ''
                }
              </div>
            </div>

            <div class="verdict-banner is-${escapeHtml(product.dealVerdict)}">
              <div>
                <h3>${escapeHtml(vm.label)}</h3>
                <p>${escapeHtml(localizeCurrencyText(product.dealVerdictNote))}</p>
              </div>
              <div class="verdict-numbers">
                <div class="verdict-stat">
                  <span>Best today</span>
                  <strong>${formatAed(product.currentBestPrice)}</strong>
                </div>
                <div class="verdict-stat">
                  <span>90-day avg</span>
                  <strong>${formatAed(product.avg90dPrice)}</strong>
                </div>
                <div class="verdict-stat">
                  <span>Retailer "was"</span>
                  <strong>${formatAed(product.listedOriginalPrice)}</strong>
                </div>
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="section-head">
              <h2>Retailer price comparison</h2>
              <span class="muted" style="font-size:0.84rem;">${sortedRetailers.length} verified listings</span>
            </div>

            <table class="retailer-table">
              <thead>
                <tr>
                  <th>Store</th>
                  <th>Price</th>
                  <th>vs. best store</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${sortedRetailers
                  .map((offer, idx) => {
                    const diff = Math.round(offer.price - bestPrice);
                    const isBest = idx === 0;
                    return `
                    <tr class="${isBest ? 'is-best-row' : ''}">
                      <td class="retailer-name-cell">
                        <strong>${escapeHtml(offer.retailer)}</strong>
                        <span class="retailer-ship">
                          ${offer.inStock === false ? 'Out of stock' : escapeHtml(localizeCurrencyText(offer.shippingNote || 'In stock'))}
                        </span>
                      </td>
                      <td class="retailer-price-cell">
                        ${formatAed(offer.price)}
                        ${
                          offer.originalPrice > offer.price
                            ? `<div class="price-was">${formatAed(offer.originalPrice)}</div>`
                            : ''
                        }
                      </td>
                      <td class="tabular">
                        ${
                          isBest
                            ? '<span class="retailer-diff-best">Best price</span>'
                            : `<span class="muted">+${formatAed(diff)}</span>`
                        }
                      </td>
                      <td style="text-align:right;">
                        <a
                          href="${safeExternalUrl(offer.url)}"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="btn ${isBest ? 'btn-cobalt' : 'btn-outline'} btn-xs"
                        >
                          Open store
                        </a>
                      </td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </section>
        </div>

        <div class="stack-lg detail-sticky">
          <section class="panel">
            <div class="section-head">
              <h2>Price history</h2>
              <div class="chart-controls-row">
                <button
                  type="button"
                  class="chart-overlay-toggle ${state.showRetailerLines ? 'is-active' : ''}"
                  id="btn-toggle-retailers-chart"
                  aria-pressed="${state.showRetailerLines ? 'true' : 'false'}"
                >
                  ${state.showRetailerLines ? 'Comparing stores' : 'Compare stores'}
                </button>
                <div class="range-switcher" role="group" aria-label="Chart time range">
                  ${['30', '60', '90']
                    .map(
                      (d) => `
                    <button type="button" class="range-btn ${state.detailRange === d ? 'is-active' : ''}" data-range="${d}">
                      ${d}d
                    </button>`
                    )
                    .join('')}
                </div>
              </div>
            </div>

            <div class="chart-stats-strip" id="chart-stats-strip">
              ${renderChartStatsHtml(activeWindow)}
            </div>

            <div class="chart-canvas-box">
              <canvas id="product-history-chart" aria-label="Historical price chart"></canvas>
            </div>

            <div class="chart-legend-row" id="chart-legend-row"></div>
          </section>

          <section class="panel stack-md">
            <div class="section-head" style="margin-bottom:0;">
              <h2>Target price alert</h2>
              ${
                alertItem
                  ? `<span class="badge ${alertItem.status === 'triggered' ? 'badge-genuine-low' : 'badge-good-value'}">
                      ${alertItem.status === 'triggered' ? 'Target reached' : 'Monitoring'}
                    </span>`
                  : ''
              }
            </div>

            <form id="detail-alert-form" class="stack-sm">
              <div class="field">
                <label for="detail-target-input">Notify me when price drops to or below (${escapeHtml(state.currency)})</label>
                <div class="inline-input-row">
                  <input
                    type="number"
                    id="detail-target-input"
                    min="1"
                    step="1"
                    value="${escapeHtml(toDisplayAmount(suggestedTarget))}"
                    required
                  />
                  <button type="submit" class="btn btn-cobalt">
                    ${alertItem ? 'Update alert' : 'Set alert'}
                  </button>
                </div>
              </div>
              <div class="preset-row">
                <button type="button" class="preset-btn" data-preset-price="${product.low90dPrice}">
                  Match 90d low (${formatAed(product.low90dPrice)})
                </button>
                <button type="button" class="preset-btn" data-preset-price="${Math.round(product.currentBestPrice * 0.9)}">
                  10% below today (${formatAed(Math.round(product.currentBestPrice * 0.9))})
                </button>
                <button type="button" class="preset-btn" data-preset-price="${Math.round(product.currentBestPrice * 0.85)}">
                  15% below today
                </button>
              </div>
            </form>

            <div class="filter-divider" style="margin:6px 0;"></div>

            <form id="detail-watch-form" class="stack-sm">
              <div class="field">
                <label for="detail-notes-input">Watchlist notes</label>
                <textarea
                  id="detail-notes-input"
                  placeholder="Add buying notes, store preference, or sale dates..."
                >${escapeHtml(watchItem ? watchItem.notes : '')}</textarea>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="submit" class="btn btn-ink btn-sm">
                  ${watchItem ? 'Save watchlist notes' : 'Save to watchlist'}
                </button>
                ${
                  watchItem
                    ? `<button type="button" class="btn btn-danger-outline btn-sm" id="btn-detail-unwatch">
                        Remove from watchlist
                      </button>`
                    : ''
                }
              </div>
            </form>
          </section>
        </div>
      </div>
    `;

    drawDetailChartAndLegend(activeWindow, alertItem);
    bindDetailEvents(product, history, watchItem, alertItem);
  } catch (err) {
    els.main.innerHTML = `
      <div class="empty-state">
        <h2>Product unavailable</h2>
        <p>${escapeHtml(err.message || 'Could not load this product.')}</p>
        <div class="empty-actions">
          <a href="#/discover" class="btn btn-cobalt btn-sm">Return to catalog</a>
        </div>
      </div>`;
  }
}

function drawDetailChartAndLegend(win, alertItem) {
  const canvas = document.getElementById('product-history-chart');
  const legendEl = document.getElementById('chart-legend-row');
  if (!canvas) return;

  const rendered = renderPriceHistoryChart(canvas, win, {
    targetPrice: alertItem ? alertItem.targetPrice : null,
    showRetailers: state.showRetailerLines,
    currency: state.currency
  });

  if (!legendEl) return;
  const retailerLegendItems =
    rendered && Array.isArray(rendered.activeRetailerLegend)
      ? rendered.activeRetailerLegend
          .map(
            (r) => `
          <span class="legend-item">
            <span class="legend-swatch" style="background:${escapeHtml(r.color)};"></span>
            ${escapeHtml(r.name)}
          </span>`
          )
          .join('')
      : '';

  legendEl.innerHTML = `
    <span class="legend-item">
      <span class="legend-swatch" style="background:#1B4DFF;"></span>
      Daily best price
    </span>
    <span class="legend-item">
      <span class="legend-swatch" style="background:#5A6478;"></span>
      Period average
    </span>
    ${
      alertItem
        ? `<span class="legend-item">
            <span class="legend-swatch" style="background:#C94A1A;"></span>
            Alert target (${formatAed(alertItem.targetPrice)})
          </span>`
        : ''
    }
    ${retailerLegendItems}
  `;
}

function renderChartStatsHtml(win) {
  if (!win) return '';
  return `
    <div class="stat-cell is-low">
      <span>${win.days}-day lowest</span>
      <strong>${formatAed(win.low)}</strong>
    </div>
    <div class="stat-cell">
      <span>${win.days}-day average</span>
      <strong>${formatAed(win.avg)}</strong>
    </div>
    <div class="stat-cell">
      <span>${win.days}-day highest</span>
      <strong>${formatAed(win.high)}</strong>
    </div>`;
}

function bindDetailEvents(product, history, watchItem, alertItem) {
  const backBtn = document.getElementById('btn-back-catalog');
  if (backBtn) backBtn.addEventListener('click', () => navigate('#/discover'));

  els.main.querySelectorAll('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.detailRange = btn.dataset.range;
      els.main.querySelectorAll('[data-range]').forEach((b) =>
        b.classList.toggle('is-active', b.dataset.range === state.detailRange)
      );
      const win = history[state.detailRange] || history['90'];
      const statsEl = document.getElementById('chart-stats-strip');
      if (statsEl) statsEl.innerHTML = renderChartStatsHtml(win);
      drawDetailChartAndLegend(win, alertItem);
    });
  });

  const retailerToggleBtn = document.getElementById('btn-toggle-retailers-chart');
  if (retailerToggleBtn) {
    retailerToggleBtn.addEventListener('click', () => {
      state.showRetailerLines = !state.showRetailerLines;
      retailerToggleBtn.classList.toggle('is-active', state.showRetailerLines);
      retailerToggleBtn.setAttribute('aria-pressed', state.showRetailerLines ? 'true' : 'false');
      retailerToggleBtn.textContent = state.showRetailerLines ? 'Comparing stores' : 'Compare stores';
      const win = history[state.detailRange] || history['90'];
      drawDetailChartAndLegend(win, alertItem);
    });
  }

  const targetInput = document.getElementById('detail-target-input');
  els.main.querySelectorAll('[data-preset-price]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (targetInput) targetInput.value = toDisplayAmount(btn.dataset.presetPrice);
    });
  });

  const alertForm = document.getElementById('detail-alert-form');
  if (alertForm) {
    alertForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.user) {
        openAuthModal('Sign in to create target price alerts and receive push notifications.');
        return;
      }
      const targetVal = fromDisplayAmount(targetInput.value);
      if (!targetVal || targetVal < 1) {
        showToast(`Enter a valid target price in ${state.currency}.`, 'warn');
        return;
      }
      try {
        const res = await savePriceAlert(product, targetVal);
        state.alerts = [
          res.alert,
          ...state.alerts.filter((a) => a._id !== res.alert._id && (!a.product || a.product._id !== product._id))
        ];
        updateNavChrome();
        await refreshConnectionUi();

        if (res.immediateHit) {
          showToast(
            `Target already reached! ${product.name} is ${formatAed(product.currentBestPrice)} at ${product.bestRetailer}.`,
            'success'
          );
          showBrowserNotification(
            `Target price hit: ${product.name}`,
            `Now ${formatAed(product.currentBestPrice)} at ${product.bestRetailer}.`,
            `/#/product/${product.slug}`
          );
        } else {
          showToast(
            res.queuedOffline
              ? `Price alert set for ${formatAed(targetVal)} (queued offline).`
              : `Price alert set for ${formatAed(targetVal)}.`,
            'success'
          );
        }
        renderProductDetailView(product.slug);
      } catch (err) {
        showToast(err.message || 'Could not save price alert.', 'warn');
      }
    });
  }

  const watchForm = document.getElementById('detail-watch-form');
  if (watchForm) {
    watchForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.user) {
        openAuthModal('Sign in to save products and personal notes in your watchlist.');
        return;
      }
      const notesVal = document.getElementById('detail-notes-input').value.trim();
      const targetVal = fromDisplayAmount(targetInput.value);
      try {
        let res;
        if (watchItem) {
          res = await updateWatchlistItem(watchItem, { notes: notesVal, targetPrice: targetVal });
        } else {
          res = await addToWatchlist(product, { notes: notesVal, targetPrice: targetVal });
        }
        state.watchlist = [
          res.item,
          ...state.watchlist.filter((w) => w._id !== res.item._id && (!w.product || w.product._id !== product._id))
        ];
        updateNavChrome();
        await refreshConnectionUi();
        showToast(
          res.queuedOffline
            ? 'Watchlist saved locally (will sync when reconnected).'
            : 'Watchlist updated.',
          'success'
        );
        renderProductDetailView(product.slug);
      } catch (err) {
        showToast(err.message || 'Could not save watchlist.', 'warn');
      }
    });
  }

  const unwatchBtn = document.getElementById('btn-detail-unwatch');
  if (unwatchBtn && watchItem) {
    unwatchBtn.addEventListener('click', async () => {
      try {
        const res = await removeWatchlistItem(watchItem);
        state.watchlist = state.watchlist.filter((w) => w._id !== watchItem._id);
        updateNavChrome();
        await refreshConnectionUi();
        showToast(
          res.queuedOffline
            ? 'Removed from watchlist (queued for sync).'
            : 'Removed from watchlist.'
        );
        renderProductDetailView(product.slug);
      } catch (err) {
        showToast(err.message || 'Could not remove item.', 'warn');
      }
    });
  }
}

/* ---------------- View 3: Watchlist (Full CRUD, Offline-Capable) ---------------- */
async function renderWatchlistView() {
  if (!state.user) {
    els.main.innerHTML = `
      <div class="empty-state">
        <h2>Your private watchlist</h2>
        <p>Sign in to track products, record target budgets, and keep personal notes synced across devices and offline sessions.</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-cobalt" id="btn-watch-signin">Sign in</button>
          <button type="button" class="btn btn-outline" id="btn-watch-demo">Use demo account</button>
        </div>
      </div>`;
    document.getElementById('btn-watch-signin').addEventListener('click', () => openAuthModal());
    document.getElementById('btn-watch-demo').addEventListener('click', handleDemoLogin);
    return;
  }

  await loadUserPrivateData();

  const totalItems = state.watchlist.length;
  const totalSavingsGap = state.watchlist.reduce((acc, item) => {
    if (!item.product || !item.targetPrice) return acc;
    return acc + Math.max(0, item.product.currentBestPrice - item.targetPrice);
  }, 0);
  const atTargetCount = state.watchlist.filter(
    (item) => item.product && item.targetPrice && item.product.currentBestPrice <= item.targetPrice
  ).length;

  const listHtml =
    totalItems > 0
      ? state.watchlist
          .map((item) => {
            const p = item.product;
            if (!p) return '';
            const vm = verdictMeta(p.dealVerdict);
            const isExt = p.source === 'external-api';
            const fallbackPath = `/images/products/fallback-${escapeHtml(p.fallbackIcon || 'box')}.svg`;
            const target = item.targetPrice || 0;
            const hit = target > 0 && p.currentBestPrice <= target;
            const gap = target > 0 ? Math.max(0, p.currentBestPrice - target) : 0;
            const progressPct =
              target > 0
                ? Math.min(100, Math.max(15, Math.round((target / Math.max(p.currentBestPrice, 1)) * 100)))
                : 0;

            return `
            <article class="watch-item-card" data-watch-id="${escapeHtml(item._id)}">
              <div class="thumb-box" data-open-product="${escapeHtml(p.slug)}">
                <img
                  src="${escapeHtml(p.imageUrl)}"
                  alt="${escapeHtml(p.name)}"
                  class="${isExt ? 'is-external-photo' : ''}"
                  data-fallback="${fallbackPath}"
                />
              </div>

              <div class="stack-sm">
                <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center;">
                  <span class="badge ${vm.cls}">${escapeHtml(vm.short)}</span>
                  ${item.pendingSync ? '<span class="badge badge-pending">Pending sync</span>' : ''}
                  ${hit ? '<span class="badge badge-genuine-low">Target reached</span>' : ''}
                </div>
                <h3 class="product-name" data-open-product="${escapeHtml(p.slug)}">
                  ${escapeHtml(p.name)}
                </h3>
                <div style="display:flex; gap:16px; align-items:baseline; flex-wrap:wrap;">
                  <span class="price-now">${formatAed(p.currentBestPrice)}</span>
                  <span class="muted" style="font-size:0.86rem;">
                    Lowest at <strong>${escapeHtml(p.bestRetailer)}</strong>
                  </span>
                  <span class="muted" style="font-size:0.84rem;">
                    90d avg ${formatAed(p.avg90dPrice)}
                  </span>
                </div>

                ${
                  target > 0
                    ? `
                  <div class="target-progress">
                    <div style="display:flex; justify-content:space-between; font-size:0.8rem;">
                      <span>Target: <strong>${formatAed(target)}</strong></span>
                      <span>${hit ? 'Ready to buy' : `${formatAed(gap)} away`}</span>
                    </div>
                    <div class="target-progress-bar">
                      <div class="target-progress-fill ${hit ? 'is-hit' : ''}" style="width:${progressPct}%;"></div>
                    </div>
                  </div>`
                    : ''
                }
              </div>

              <form class="watch-controls" data-watch-edit-form="${escapeHtml(item._id)}">
                <div class="field">
                  <label>Target price (${escapeHtml(state.currency)})</label>
                  <input type="number" name="targetPrice" min="1" value="${escapeHtml(toDisplayAmount(item.targetPrice))}" placeholder="${state.currency === 'USD' ? 'e.g. 250' : 'e.g. 950'}" />
                </div>
                <div class="field">
                  <label>Personal notes</label>
                  <textarea name="notes" rows="2" placeholder="Store preference or budget note...">${escapeHtml(item.notes || '')}</textarea>
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button type="submit" class="btn btn-cobalt btn-xs">Save changes</button>
                  <a href="#/product/${encodeURIComponent(p.slug)}" class="btn btn-outline btn-xs">Chart</a>
                  <button type="button" class="btn btn-danger-outline btn-xs" data-watch-remove="${escapeHtml(item._id)}">
                    Remove
                  </button>
                </div>
              </form>
            </article>`;
          })
          .join('')
      : `
        <div class="empty-state">
          <h2>Your watchlist is empty</h2>
          <p>Browse the catalog and save products you plan to buy so you can compare price drops over time.</p>
          <div class="empty-actions">
            <a href="#/discover" class="btn btn-cobalt btn-sm">Browse products</a>
          </div>
        </div>`;

  els.main.innerHTML = `
    <div class="workspace-header">
      <div>
        <h1>My watchlist</h1>
        <p>Track products, update target budgets, and edit notes online or in Airplane Mode.</p>
      </div>
      <a href="#/discover" class="btn btn-outline btn-sm">Add more products</a>
    </div>

    <div class="summary-bar">
      <div class="summary-tile">
        <span>Tracked products</span>
        <strong>${totalItems}</strong>
      </div>
      <div class="summary-tile">
        <span>At or below target</span>
        <strong style="color:var(--signal-drop);">${atTargetCount}</strong>
      </div>
      <div class="summary-tile">
        <span>Remaining target gap</span>
        <strong>${formatAed(totalSavingsGap)}</strong>
      </div>
      <div class="summary-tile">
        <span>Pending offline sync</span>
        <strong>${state.pendingSyncCount}</strong>
      </div>
    </div>

    <div class="ledger-list">
      ${listHtml}
    </div>
  `;

  els.main.querySelectorAll('[data-open-product]').forEach((el) => {
    el.addEventListener('click', () => {
      navigate(`#/product/${encodeURIComponent(el.dataset.openProduct)}`);
    });
  });

  els.main.querySelectorAll('[data-watch-edit-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = form.dataset.watchEditForm;
      const item = state.watchlist.find((w) => String(w._id) === String(id));
      if (!item) return;

      const formData = new FormData(form);
      const notes = String(formData.get('notes') || '').trim();
      const rawTarget = String(formData.get('targetPrice') || '').trim();
      const targetPrice = rawTarget ? fromDisplayAmount(rawTarget) : null;

      try {
        const res = await updateWatchlistItem(item, { notes, targetPrice });
        state.watchlist = state.watchlist.map((w) => (w._id === item._id ? res.item : w));
        await refreshConnectionUi();
        showToast(
          res.queuedOffline
            ? 'Changes saved offline (queued for sync).'
            : 'Watchlist item saved.',
          'success'
        );
        renderWatchlistView();
      } catch (err) {
        showToast(err.message || 'Could not update item.', 'warn');
      }
    });
  });

  els.main.querySelectorAll('[data-watch-remove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.watchRemove;
      const item = state.watchlist.find((w) => String(w._id) === String(id));
      if (!item) return;

      try {
        const res = await removeWatchlistItem(item);
        state.watchlist = state.watchlist.filter((w) => w._id !== item._id);
        updateNavChrome();
        await refreshConnectionUi();
        showToast(
          res.queuedOffline
            ? 'Removed offline (queued for sync).'
            : 'Removed from watchlist.'
        );
        renderWatchlistView();
      } catch (err) {
        showToast(err.message || 'Could not remove item.', 'warn');
      }
    });
  });
}

/* ---------------- View 4: Price Alerts & Push Notifications ---------------- */
async function renderAlertsView() {
  if (!state.user) {
    els.main.innerHTML = `
      <div class="empty-state">
        <h2>Target-price alerts &amp; push notifications</h2>
        <p>Sign in to set target AED prices and get notified automatically when a retailer drops below your threshold.</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-cobalt" id="btn-alerts-signin">Sign in</button>
          <button type="button" class="btn btn-outline" id="btn-alerts-demo">Use demo account</button>
        </div>
      </div>`;
    document.getElementById('btn-alerts-signin').addEventListener('click', () => openAuthModal());
    document.getElementById('btn-alerts-demo').addEventListener('click', handleDemoLogin);
    return;
  }

  await loadUserPrivateData();

  const notifPermission = 'Notification' in window ? Notification.permission : 'unsupported';
  const pushStatusText =
    notifPermission === 'granted'
      ? 'Browser alerts active on this device'
      : notifPermission === 'denied'
      ? 'Notifications blocked in browser settings'
      : notifPermission === 'unsupported'
      ? 'Notifications API unsupported in this browser'
      : 'Notifications not enabled yet';

  const triggered = state.alerts.filter((a) => a.status === 'triggered');
  const activeOrPaused = state.alerts.filter((a) => a.status !== 'triggered');

  const renderAlertCard = (alert) => {
    const p = alert.product;
    if (!p) return '';
    const isHit = alert.status === 'triggered';
    const isPaused = alert.status === 'paused';
    const isExt = p.source === 'external-api';
    const fallbackPath = `/images/products/fallback-${escapeHtml(p.fallbackIcon || 'box')}.svg`;
    const gap = Math.max(0, p.currentBestPrice - alert.targetPrice);

    return `
      <article class="alert-item-card ${isHit ? 'is-triggered' : ''}">
        <div class="thumb-box" data-open-product="${escapeHtml(p.slug)}">
          <img
            src="${escapeHtml(p.imageUrl)}"
            alt="${escapeHtml(p.name)}"
            class="${isExt ? 'is-external-photo' : ''}"
            data-fallback="${fallbackPath}"
          />
        </div>

        <div class="stack-sm">
          <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center;">
            <span class="badge ${isHit ? 'badge-genuine-low' : isPaused ? 'badge-fair-price' : 'badge-good-value'}">
              ${isHit ? 'Target reached' : isPaused ? 'Paused' : 'Watching price'}
            </span>
            ${alert.pendingSync ? '<span class="badge badge-pending">Pending sync</span>' : ''}
          </div>
          <h3 class="product-name" data-open-product="${escapeHtml(p.slug)}">
            ${escapeHtml(p.name)}
          </h3>
          <div style="display:flex; gap:16px; align-items:baseline; flex-wrap:wrap;">
            <span class="price-now">${formatAed(p.currentBestPrice)}</span>
            <span class="muted" style="font-size:0.86rem;">
              Target: <strong>${formatAed(alert.targetPrice)}</strong>
            </span>
            <span class="muted" style="font-size:0.84rem;">
              ${
                isHit
                  ? `Hit at ${escapeHtml(alert.triggeredRetailer || p.bestRetailer)} (${escapeHtml(formatDateTime(alert.triggeredAt))})`
                  : `${formatAed(gap)} above your target`
              }
            </span>
          </div>
        </div>

        <form class="watch-controls" data-alert-edit-form="${escapeHtml(alert._id)}">
          <div class="field">
            <label>Target price (${escapeHtml(state.currency)})</label>
            <div class="inline-input-row">
              <input type="number" name="targetPrice" min="1" value="${escapeHtml(toDisplayAmount(alert.targetPrice))}" required />
              <button type="submit" class="btn btn-outline btn-sm">Update</button>
            </div>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            ${
              !isHit
                ? `<button type="button" class="btn btn-cobalt btn-xs" data-alert-simulate="${escapeHtml(alert._id)}" ${!navigator.onLine ? 'disabled' : ''}>
                    Simulate price drop
                  </button>`
                : `<a href="#/product/${encodeURIComponent(p.slug)}" class="btn btn-cobalt btn-xs">
                    Inspect deal
                  </a>`
            }
            <button type="button" class="btn btn-outline btn-xs" data-alert-toggle="${escapeHtml(alert._id)}">
              ${isPaused ? 'Resume' : isHit ? 'Re-arm' : 'Pause'}
            </button>
            <button type="button" class="btn btn-danger-outline btn-xs" data-alert-delete="${escapeHtml(alert._id)}">
              Delete
            </button>
          </div>
        </form>
      </article>`;
  };

  els.main.innerHTML = `
    <div class="workspace-header">
      <div>
        <h1>Price alerts</h1>
        <p>Automated cron monitoring checks retailer offers and triggers notifications when prices cross your target.</p>
      </div>
      <a href="#/discover" class="btn btn-outline btn-sm">Find products to track</a>
    </div>

    <section class="push-strip">
      <div>
        <strong>Push notifications</strong>
        <p class="muted" style="font-size:0.86rem; margin-top:2px;">${escapeHtml(pushStatusText)}</p>
      </div>
      <div class="push-strip-actions">
        ${
          notifPermission !== 'granted'
            ? `<button type="button" class="btn btn-cobalt btn-sm" id="btn-enable-push">
                Enable push alerts
              </button>`
            : `<button type="button" class="btn btn-outline btn-sm" id="btn-test-push">
                Send test notification
              </button>`
        }
        <button type="button" class="btn btn-ink btn-sm" id="btn-check-prices-now" ${!navigator.onLine ? 'disabled' : ''}>
          Run live price check
        </button>
      </div>
    </section>

    ${
      state.alerts.length === 0
        ? `
        <div class="empty-state">
          <h2>No price alerts yet</h2>
          <p>Open any product, inspect its 90-day low, and set a target AED price to get alerted automatically.</p>
          <div class="empty-actions">
            <a href="#/discover" class="btn btn-cobalt btn-sm">Browse products</a>
          </div>
        </div>`
        : `
        <div class="stack-lg">
          ${
            triggered.length > 0
              ? `
            <section class="stack-sm">
              <div class="section-head" style="margin-bottom:4px;">
                <h2>Target reached (${triggered.length})</h2>
              </div>
              <div class="ledger-list">
                ${triggered.map(renderAlertCard).join('')}
              </div>
            </section>`
              : ''
          }

          ${
            activeOrPaused.length > 0
              ? `
            <section class="stack-sm">
              <div class="section-head" style="margin-bottom:4px;">
                <h2>Monitoring (${activeOrPaused.length})</h2>
              </div>
              <div class="ledger-list">
                ${activeOrPaused.map(renderAlertCard).join('')}
              </div>
            </section>`
              : ''
          }
        </div>`
    }
  `;

  bindAlertEvents();
}

function bindAlertEvents() {
  els.main.querySelectorAll('[data-open-product]').forEach((el) => {
    el.addEventListener('click', () => {
      navigate(`#/product/${encodeURIComponent(el.dataset.openProduct)}`);
    });
  });

  const enableBtn = document.getElementById('btn-enable-push');
  if (enableBtn) {
    enableBtn.addEventListener('click', async () => {
      const res = await enablePushAlerts();
      showToast(res.message, res.status === 'subscribed' || res.status === 'local-notifications' ? 'success' : 'warn');
      if (res.status === 'subscribed' || res.status === 'local-notifications') {
        await showBrowserNotification(
          'PriceTrail alerts enabled',
          'You will be alerted as soon as a tracked item drops to your target price.'
        );
      }
      renderAlertsView();
    });
  }

  const testBtn = document.getElementById('btn-test-push');
  if (testBtn) {
    testBtn.addEventListener('click', async () => {
      try {
        if (navigator.onLine) {
          await triggerServerTestPush().catch(() => {});
        }
        const shown = await showBrowserNotification(
          'PriceTrail test alert',
          'Smart price monitoring is connected and ready for target hits.',
          '/#/alerts'
        );
        showToast(shown ? 'Test notification displayed.' : 'Notification sent.', 'success');
      } catch (err) {
        showToast(err.message || 'Could not send test notification.', 'warn');
      }
    });
  }

  const checkNowBtn = document.getElementById('btn-check-prices-now');
  if (checkNowBtn) {
    checkNowBtn.addEventListener('click', async () => {
      checkNowBtn.disabled = true;
      checkNowBtn.textContent = 'Checking retailers...';
      try {
        const res = await runLivePriceCheck();
        if (res.triggeredAlerts && res.triggeredAlerts.length > 0) {
          for (const hit of res.triggeredAlerts) {
            await showBrowserNotification(
              `Price drop alert: ${hit.productName}`,
              `Dropped to ${formatAed(hit.currentBestPrice)} at ${hit.bestRetailer}.`,
              `/#/product/${hit.productSlug}`
            );
          }
          showToast(
            `${res.triggeredAlerts.length} alert(s) triggered after checking ${res.updatedProducts} products.`,
            'success'
          );
        } else {
          showToast(`Checked ${res.updatedProducts} retailer feeds — prices refreshed.`);
        }
        await renderAlertsView();
      } catch (err) {
        showToast(err.message || 'Price check requires a live connection.', 'warn');
        checkNowBtn.disabled = false;
        checkNowBtn.textContent = 'Run live price check';
      }
    });
  }

  els.main.querySelectorAll('[data-alert-edit-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = form.dataset.alertEditForm;
      const alert = state.alerts.find((a) => String(a._id) === String(id));
      if (!alert) return;

      const targetPrice = fromDisplayAmount(new FormData(form).get('targetPrice'));
      if (!targetPrice || targetPrice < 1) {
        showToast(`Enter a valid target price in ${state.currency}.`, 'warn');
        return;
      }

      try {
        const res = await updatePriceAlert(alert, { targetPrice });
        state.alerts = state.alerts.map((a) => (a._id === alert._id ? res.alert : a));
        updateNavChrome();
        await refreshConnectionUi();
        showToast(res.queuedOffline ? 'Target saved offline.' : 'Alert target updated.', 'success');
        renderAlertsView();
      } catch (err) {
        showToast(err.message || 'Could not update alert.', 'warn');
      }
    });
  });

  els.main.querySelectorAll('[data-alert-toggle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.alertToggle;
      const alert = state.alerts.find((a) => String(a._id) === String(id));
      if (!alert) return;

      const nextStatus = alert.status === 'paused' ? 'active' : alert.status === 'triggered' ? 'active' : 'paused';
      try {
        const res = await updatePriceAlert(alert, { status: nextStatus });
        state.alerts = state.alerts.map((a) => (a._id === alert._id ? res.alert : a));
        updateNavChrome();
        await refreshConnectionUi();
        showToast(`Alert ${nextStatus === 'paused' ? 'paused' : 'activated'}.`);
        renderAlertsView();
      } catch (err) {
        showToast(err.message || 'Could not update alert status.', 'warn');
      }
    });
  });

  els.main.querySelectorAll('[data-alert-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.alertDelete;
      const alert = state.alerts.find((a) => String(a._id) === String(id));
      if (!alert) return;

      try {
        const res = await deletePriceAlert(alert);
        state.alerts = state.alerts.filter((a) => a._id !== alert._id);
        updateNavChrome();
        await refreshConnectionUi();
        showToast(res.queuedOffline ? 'Deleted offline (queued for sync).' : 'Alert deleted.');
        renderAlertsView();
      } catch (err) {
        showToast(err.message || 'Could not delete alert.', 'warn');
      }
    });
  });

  els.main.querySelectorAll('[data-alert-simulate]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.alertSimulate;
      btn.disabled = true;
      btn.textContent = 'Dropping price...';
      try {
        const res = await simulateAlertDrop(id);
        const prod = res.product;
        showToast(
          `Price dropped to ${formatAed(prod.currentBestPrice)} at ${prod.bestRetailer}! Alert triggered.`,
          'success'
        );
        await showBrowserNotification(
          `Price target hit: ${prod.name}`,
          `Now ${formatAed(prod.currentBestPrice)} at ${prod.bestRetailer} (target: ${formatAed(res.alert.targetPrice)}).`,
          `/#/product/${prod.slug}`
        );
        await renderAlertsView();
      } catch (err) {
        showToast(err.message || 'Could not simulate price drop.', 'warn');
        btn.disabled = false;
        btn.textContent = 'Simulate price drop';
      }
    });
  });
}

/* ---------------- Modals: Auth, Profile, and Offline/PWA Diagnostics ---------------- */
function setAuthMode(mode) {
  state.authMode = mode;
  els.authTabs.forEach((tab) => {
    const active = tab.dataset.authMode === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  els.authNameField.hidden = mode !== 'register';
  els.authTitle.textContent = mode === 'register' ? 'Create a PriceTrail account' : 'Sign in to PriceTrail';
  els.authSubmitBtn.textContent = mode === 'register' ? 'Create account' : 'Sign in';
  els.authPassword.setAttribute('autocomplete', mode === 'register' ? 'new-password' : 'current-password');
  els.authError.hidden = true;
}

function openAuthModal(hint = '') {
  setAuthMode('login');
  if (hint) {
    els.authError.hidden = false;
    els.authError.style.color = 'var(--ink-soft)';
    els.authError.textContent = hint;
  } else {
    els.authError.hidden = true;
  }
  els.authModal.hidden = false;
  els.authEmail.focus();
}

function openProfileModal() {
  if (!state.user) {
    openAuthModal();
    return;
  }
  els.profileEmailSub.textContent = state.user.email;
  const notifState = 'Notification' in window ? Notification.permission : 'unsupported';
  els.profileSummary.innerHTML = `
    <div><strong>${escapeHtml(state.user.name)}</strong></div>
    <div class="muted">Watchlist items: ${state.watchlist.length}</div>
    <div class="muted">Active / triggered alerts: ${state.alerts.length}</div>
    <div class="muted">Browser notifications: ${escapeHtml(notifState)}</div>
    <div class="muted">Display mode: ${isStandaloneMode() ? 'Installed PWA (standalone)' : 'Browser tab'}</div>
  `;
  els.profileModal.hidden = false;
}

async function openDiagnosticsModal() {
  els.diagModal.hidden = false;
  els.diagBody.innerHTML = '<p class="muted">Inspecting Service Worker caches, IndexedDB, and API status...</p>';

  const [swInfo, dbInfo, healthRes] = await Promise.all([
    getSwStatusAndStats(),
    getStorageSummary(),
    fetchHealth()
  ]);

  const cacheStats = swInfo.cacheStats || { shellCount: 0, apiCount: 0, mediaCount: 0, totalCached: 0 };
  const health = healthRes.health;

  els.diagBody.innerHTML = `
    <div class="diag-grid">
      <div class="diag-card">
        <span>Network connectivity</span>
        <strong style="color:${navigator.onLine ? 'var(--signal-drop)' : 'var(--signal-warn)'};">
          ${navigator.onLine ? 'Online' : 'Offline (Airplane Mode)'}
        </strong>
      </div>
      <div class="diag-card">
        <span>Service Worker &amp; Sync</span>
        <strong>${escapeHtml(swInfo.state)} ${swInfo.controlling ? '(controlling page)' : ''}</strong>
        <span style="margin-top:4px;">Background Sync API: ${swInfo.backgroundSyncSupported ? 'Supported (pricetrail-sync)' : 'Online-event fallback'}</span>
      </div>
      <div class="diag-card">
        <span>Cache Storage assets</span>
        <strong class="tabular">${cacheStats.totalCached} cached entries</strong>
        <span style="margin-top:4px;">Shell: ${cacheStats.shellCount} / API: ${cacheStats.apiCount} / Media: ${cacheStats.mediaCount}</span>
      </div>
      <div class="diag-card">
        <span>IndexedDB offline store</span>
        <strong class="tabular">${dbInfo.products} products, ${dbInfo.histories} charts</strong>
        <span style="margin-top:4px;">Watchlist: ${dbInfo.watchlist} / Alerts: ${dbInfo.alerts} / Queue: ${dbInfo.pendingSync}</span>
      </div>
      <div class="diag-card">
        <span>MongoDB database</span>
        <strong>${health && health.database && health.database.connected ? 'Connected' : 'Unavailable (using local cache)'}</strong>
        ${health ? `<span style="margin-top:4px;">${health.counts.priceRecords.toLocaleString()} price records stored</span>` : ''}
      </div>
      <div class="diag-card">
        <span>Scheduled cron &amp; hybrid API</span>
        <strong>${health && health.cron && health.cron.active ? 'Cron active' : 'Offline snapshot'}</strong>
        ${health ? `<span style="margin-top:4px;">Hybrid: ${escapeHtml(health.hybrid.status)}</span>` : ''}
      </div>
    </div>

    <div class="diag-guide">
      <strong>Airplane Mode verification:</strong> Once at least one catalog load completes, turn on Airplane Mode (or DevTools Network &gt; Offline) and reload the page. PriceTrail serves the complete App Shell from Cache Storage and powers search, filters, retailer tables, 30/60/90-day Chart.js graphs, and watchlist edits from IndexedDB.
    </div>
  `;

  els.btnPrecacheAll.disabled = !navigator.onLine;
  els.btnSyncQueueNow.disabled = !navigator.onLine || dbInfo.pendingSync === 0;
}

async function handleDemoLogin() {
  try {
    const res = await loginDemo();
    state.user = res.user;
    if (res.user && res.user.currency) {
      state.currency = res.user.currency;
      syncCurrencyButtons();
    }
    els.authModal.hidden = true;
    showToast(`Signed in as ${res.user.name} (demo account).`, 'success');
    await loadUserPrivateData();
    handleRouteChange();
  } catch (err) {
    showToast(err.message || 'Demo sign-in requires a live connection.', 'warn');
  }
}

async function handleReconnectSync() {
  if (!navigator.onLine) return;
  const result = await flushOfflineSyncQueue();
  state.usingCachedData = false;
  if (result.synced > 0) {
    showToast(`Synced ${result.synced} offline change(s) to MongoDB.`, 'success');
    await loadUserPrivateData();
    handleRouteChange();
  }
  await refreshConnectionUi();
}

/* ---------------- Global Event Wiring & Boot ---------------- */
function bindGlobalEvents() {
  // CSP-safe capture handler for fallback images when external API images fail offline
  els.main.addEventListener(
    'error',
    (event) => {
      const target = event.target;
      if (target && target.tagName === 'IMG' && target.dataset.fallback && !target.dataset.fallbackApplied) {
        target.dataset.fallbackApplied = '1';
        target.classList.remove('is-external-photo');
        target.src = target.dataset.fallback;
      }
    },
    true
  );

  // Global search with live debounce + '/' shortcut
  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filters.q = els.searchInput.value.trim();
      if (state.route !== 'discover') {
        navigate('#/discover');
      } else {
        renderDiscoverView();
      }
    }, 180);
  });

  els.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.filters.q = els.searchInput.value.trim();
    if (state.route !== 'discover') {
      navigate('#/discover');
    } else {
      renderDiscoverView();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      els.searchInput.focus();
    }
    if (e.key === 'Escape') {
      els.authModal.hidden = true;
      els.profileModal.hidden = true;
      els.diagModal.hidden = true;
    }
  });

  // Currency switcher buttons (footer + profile modal)
  document.querySelectorAll('[data-currency-choice]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = btn.dataset.currencyChoice;
      if (next === state.currency) return;
      state.currency = next;
      syncCurrencyButtons();
      const res = await updateUserCurrency(next);
      if (res.user) state.user = res.user;
      showToast(
        res.persistedServer
          ? `Display currency set to ${next} and saved to account.`
          : `Display currency set to ${next}.`,
        'success'
      );
      handleRouteChange();
    });
  });

  // Modals close buttons & backdrop clicks
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modal = document.getElementById(btn.dataset.closeModal);
      if (modal) modal.hidden = true;
    });
  });

  [els.authModal, els.profileModal, els.diagModal].forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.hidden = true;
    });
  });

  // Topbar & Ribbon actions
  els.btnAccount.addEventListener('click', () => {
    if (state.user) openProfileModal();
    else openAuthModal();
  });

  els.connBtn.addEventListener('click', openDiagnosticsModal);
  els.btnRibbonDiag.addEventListener('click', openDiagnosticsModal);
  els.btnFooterDiag.addEventListener('click', openDiagnosticsModal);

  els.btnRibbonSync.addEventListener('click', handleReconnectSync);
  els.btnSyncQueueNow.addEventListener('click', async () => {
    await handleReconnectSync();
    await openDiagnosticsModal();
  });

  els.btnPrecacheAll.addEventListener('click', async () => {
    els.btnPrecacheAll.disabled = true;
    els.btnPrecacheAll.textContent = 'Caching charts...';
    const count = await precacheCatalogForAirplaneMode(
      state.allProducts.length ? state.allProducts : state.products
    );
    showToast(`Pre-cached ${count} product charts for Airplane Mode.`, 'success');
    els.btnPrecacheAll.textContent = 'Pre-cache all charts for Airplane Mode';
    await openDiagnosticsModal();
  });

  // Auth modal controls
  els.authTabs.forEach((tab) => {
    tab.addEventListener('click', () => setAuthMode(tab.dataset.authMode));
  });

  els.authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.authError.hidden = true;
    els.authError.style.color = 'var(--signal-warn)';

    const name = els.authName.value.trim();
    const email = els.authEmail.value.trim();
    const password = els.authPassword.value;

    els.authSubmitBtn.disabled = true;
    try {
      const res =
        state.authMode === 'register'
          ? await register(name, email, password)
          : await login(email, password);
      state.user = res.user;
      if (res.user && res.user.currency) {
        state.currency = res.user.currency;
        syncCurrencyButtons();
      }
      els.authModal.hidden = true;
      els.authForm.reset();
      showToast(`Welcome, ${res.user.name}.`, 'success');
      await loadUserPrivateData();
      handleRouteChange();
    } catch (err) {
      els.authError.textContent = err.message || 'Authentication failed.';
      els.authError.hidden = false;
    } finally {
      els.authSubmitBtn.disabled = false;
    }
  });

  els.btnDemoLogin.addEventListener('click', handleDemoLogin);

  // Profile modal controls
  els.btnProfilePush.addEventListener('click', async () => {
    const res = await enablePushAlerts();
    showToast(res.message, res.status === 'subscribed' || res.status === 'local-notifications' ? 'success' : 'warn');
    openProfileModal();
  });

  els.btnProfileDiag.addEventListener('click', () => {
    els.profileModal.hidden = true;
    openDiagnosticsModal();
  });

  els.btnSignOut.addEventListener('click', async () => {
    await clearSession();
    state.user = null;
    state.watchlist = [];
    state.alerts = [];
    els.profileModal.hidden = true;
    updateNavChrome();
    await refreshConnectionUi();
    showToast('Signed out.');
    handleRouteChange();
  });

  // Connectivity events
  window.addEventListener('online', async () => {
    state.isOnline = true;
    state.usingCachedData = false;
    showToast('Back online — syncing saved changes.', 'success');
    await handleReconnectSync();
    await loadCatalog();
    if (state.route === 'discover') renderDiscoverView();
  });

  window.addEventListener('offline', async () => {
    state.isOnline = false;
    state.usingCachedData = true;
    await refreshConnectionUi();
    showToast('Offline mode active — running from Service Worker & IndexedDB.', 'warn');
  });

  window.addEventListener('hashchange', handleRouteChange);
}

async function boot() {
  bindGlobalEvents();

  // Register PWA Service Worker & install prompt
  initInstallPrompt(els.btnInstall, () => {
    showToast('PriceTrail installed as a standalone app.', 'success');
  });

  await registerServiceWorker({
    onUpdateReady: () => {
      showToast('A newer version of PriceTrail is ready. Reload to update.');
    },
    onBackgroundSync: async (data) => {
      showToast(`Background Sync synced ${data.synced} offline change(s).`, 'success');
      await loadUserPrivateData();
      await refreshConnectionUi();
      if (state.route === 'watchlist' || state.route === 'alerts') {
        handleRouteChange();
      }
    }
  });

  // Verify existing JWT session (or preserve locally if starting in Airplane Mode)
  const session = await verifySession();
  state.user = session ? session.user : null;
  if (state.user && state.user.currency) {
    state.currency = state.user.currency;
  }
  syncCurrencyButtons();
  if (session && session.offline) {
    state.usingCachedData = true;
  }

  if (state.user) {
    if (navigator.onLine) {
      await flushOfflineSyncQueue();
    }
    await loadUserPrivateData();
  } else {
    updateNavChrome();
  }

  await refreshConnectionUi();
  await handleRouteChange();
}

boot();

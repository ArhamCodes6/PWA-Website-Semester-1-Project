# PriceTrail — Full-Stack Price Tracking & Comparison PWA

**Track prices. Compare stores. Buy smarter.**  
Author: Arham Sarwar Qazi (Student ID: 1077)

PriceTrail is an installable, offline-capable full-stack Progressive Web Application built with **Node.js, Express.js, MongoDB (Mongoose), HTML5/CSS3/ES Modules, Chart.js, IndexedDB, Background Sync API, Web Push (VAPID), and a Cache-First/Network-First Service Worker**.

## Key Features Implemented

1. **User Registration, Login & Security Hardening**: `bcryptjs` password hashing, JWT sessions, Zod request validation (`server/middleware/validate.js`), and `express-rate-limit` brute-force protection (`server/middleware/rateLimit.js`).
2. **Product Search & Discovery**: Instant search across names, brands, categories, and stores; Deal Reality Spotlight comparing genuine 90-day lows against inflated-discount traps.
3. **Multi-Retailer Price Comparison**: Side-by-side retailer ledger (Amazon.ae, Noon, Sharaf DG, Jumbo, Carrefour UAE, Virgin Megastore) with best-price highlight and external store links.
4. **Interactive 30/60/90-Day Price History + Per-Retailer Overlay**: Local Chart.js graphs with lowest/average/highest stats, target-price reference threshold, and a **Compare stores** multi-line toggle overlaying individual retailer curves.
5. **Watchlist (Full CRUD) & Currency Switcher**: Create, read, update personal notes & target budgets, and remove items; toggle **AED / USD** display currency (persisted via `PATCH /api/auth/preferences`).
6. **Price Alerts & Web Push Notifications**: Target-price rules evaluated by `node-cron` (`server/services/priceRefreshCron.js`) and dispatched with `web-push` (VAPID) + Notifications API fallback, plus live check and simulated price-drop tools.
7. **Search, Filter & Sort**: Filter by category, retailer, AED price range, deal verdict, and data source; sort by popularity, biggest real discount, or price.
8. **MongoDB Persistence**: Mongoose models for `User`, `Product`, `PriceRecord`, `WatchlistItem`, `PriceAlert`, and `PushSubscription`.
9. **Installable PWA, Richer Install UI & Airplane Mode**: `manifest.json` with PNG/SVG icons + wide/narrow install screenshots, locally vendored Chart.js & WOFF2 fonts, Cache-First App Shell + Network-First API Service Worker (`public/sw.js`), IndexedDB offline mirror, and **Background Sync API** (`pricetrail-sync`) for offline mutation replay.
10. **Hybrid Data Layer**: Merges the curated MongoDB UAE dataset (`source: 'local-dataset'`) with live normalized products fetched from DummyJSON (`source: 'external-api'`), with automatic offline fallback.

## Running Locally

Prerequisites: Node.js 18+ and MongoDB running locally on `mongodb://127.0.0.1:27017` (or set `MONGODB_URI` in `.env`).

```bash
npm install
npm run build:assets   # Generates icons, screenshots, local fonts, Chart.js bundle, and product SVGs
npm start              # Connects to MongoDB, auto-seeds data, starts cron & serves http://localhost:3000
```

Demo shopper account: `demo@pricetrail.app` / `Demo1234!` (or click **Use demo account** in the Sign In modal).

## Automated Tests & Postman Collection

- **Run automated REST API & PWA tests**:
  ```bash
  npm test
  ```
- **Postman Collection**: Import `docs/PriceTrail.postman_collection.json` into Postman to inspect and test every endpoint with automatic JWT capture.

## Deploying over HTTPS (Render + MongoDB Atlas)

Real-device mobile installation, native Web Push, and hardware Airplane Mode demos require HTTPS:

1. Create a free MongoDB Atlas cluster, allow network access (`0.0.0.0/0`), and copy your `MONGODB_URI`.
2. Push this repository to GitHub and create a new **Blueprint** on [Render](https://render.com) — Render automatically detects `render.yaml`.
3. Paste your `MONGODB_URI` in Render's environment prompts (or generate static VAPID keys via `npx web-push generate-vapid-keys` and set `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`).
4. Alternatively, build and run the included container anywhere with `docker build -t pricetrail . && docker run -p 3000:3000 --env-file .env pricetrail`.

## Verifying Airplane Mode

1. Open `http://localhost:3000` (or your HTTPS URL) while online and wait ~2 seconds for the Service Worker to install and pre-cache the catalog & charts.
2. Click the **Online** pill in the top bar to confirm the Service Worker, Background Sync API, Cache Storage, and IndexedDB are ready.
3. Enable **Airplane Mode** (or Chrome DevTools → Network → **Offline**) and reload the page.
4. Search, filter, inspect any product's multi-retailer comparison and 30/60/90-day per-retailer chart, and edit Watchlist notes or alerts — edits queue in IndexedDB and replay automatically via Background Sync / reconnect.

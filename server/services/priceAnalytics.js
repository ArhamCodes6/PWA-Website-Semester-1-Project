/**
 * Reduces raw per-retailer PriceRecord docs into a sorted daily-lowest price array
 * over the specified trailing window (default 90 days) so banner analytics and
 * Chart.js 90-day stats always match identically.
 */
function extractDailyMinPrices(records, days = 90) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const dailyMap = new Map();
  for (const r of records) {
    const dt = new Date(r.recordedAt);
    if (dt < cutoff) continue;
    const key = dt.toISOString().slice(0, 10);
    const prev = dailyMap.get(key);
    if (prev === undefined || r.price < prev) {
      dailyMap.set(key, r.price);
    }
  }
  return Array.from(dailyMap.values());
}

/**
 * Computes transparent price analytics and deal-honesty verdicts
 * comparing current best store price against 90-day historical reality.
 */
function computeProductAnalytics(retailers, historyPrices = []) {
  const inStockOffers = retailers.filter((r) => r.inStock !== false);
  const candidateOffers = inStockOffers.length > 0 ? inStockOffers : retailers;

  const sortedOffers = [...candidateOffers].sort((a, b) => a.price - b.price);
  const bestOffer = sortedOffers[0] || {
    retailer: 'Unknown',
    price: 0,
    originalPrice: 0
  };

  const currentBestPrice = Math.round(bestOffer.price);
  const bestRetailer = bestOffer.retailer;
  const listedOriginalPrice = Math.round(
    Math.max(bestOffer.originalPrice || currentBestPrice, currentBestPrice)
  );

  const series = historyPrices.length > 0 ? historyPrices : [currentBestPrice];

  const low90dPrice = Math.round(Math.min(...series));
  const high90dPrice = Math.round(Math.max(...series));
  const avg90dPrice = Math.round(
    series.reduce((sum, val) => sum + val, 0) / series.length
  );

  // Real discount relative to 90-day average (positive = cheaper than usual, negative = more expensive than usual)
  const realDiscountPct =
    avg90dPrice > 0
      ? Math.round(((avg90dPrice - currentBestPrice) / avg90dPrice) * 100)
      : 0;

  // What the retailer claims as a crossed-out discount
  const advertisedDiscountPct =
    listedOriginalPrice > currentBestPrice
      ? Math.round(
          ((listedOriginalPrice - currentBestPrice) / listedOriginalPrice) * 100
        )
      : 0;

  let dealVerdict = 'fair-price';
  let dealVerdictNote = `Trading within normal 90-day range (avg AED ${avg90dPrice.toLocaleString()}).`;

  const nearHistoricalLow = currentBestPrice <= Math.round(low90dPrice * 1.03);

  if (advertisedDiscountPct >= 14 && realDiscountPct <= 2) {
    // Classic fake / inflated MSRP discount trap
    dealVerdict = 'inflated-discount';
    const overAvg = currentBestPrice - avg90dPrice;
    dealVerdictNote =
      overAvg > 0
        ? `Listed at ${advertisedDiscountPct}% off, yet AED ${overAvg.toLocaleString()} above its 90-day average.`
        : `Advertised as ${advertisedDiscountPct}% off, but this matches its usual 90-day price (avg AED ${avg90dPrice.toLocaleString()}).`;
  } else if (nearHistoricalLow && realDiscountPct >= 8) {
    dealVerdict = 'genuine-low';
    dealVerdictNote = `Lowest price in 90 days — ${realDiscountPct}% below its AED ${avg90dPrice.toLocaleString()} average.`;
  } else if (realDiscountPct >= 6) {
    dealVerdict = 'good-value';
    dealVerdictNote = `${realDiscountPct}% below its 90-day average (low was AED ${low90dPrice.toLocaleString()}).`;
  } else if (realDiscountPct <= -5) {
    dealVerdict = 'inflated-discount';
    dealVerdictNote = `Currently ${Math.abs(realDiscountPct)}% above its 90-day average — consider setting a price alert.`;
  }

  return {
    currentBestPrice,
    bestRetailer,
    listedOriginalPrice,
    avg90dPrice,
    low90dPrice,
    high90dPrice,
    realDiscountPct,
    advertisedDiscountPct,
    dealVerdict,
    dealVerdictNote
  };
}

/**
 * Generates deterministic, realistic 90-day daily price points per retailer
 * following a named market shape so charts look authentic and consistent.
 */
function generateHistoricalSeries({
  basePrice,
  retailers,
  pattern = 'steady-drop',
  seedOffset = 1,
  days = 90
}) {
  const records = [];
  const now = new Date();
  now.setHours(12, 0, 0, 0);

  // Build daily market multiplier curve over `days` days (0 = oldest, days-1 = today)
  for (let d = days - 1; d >= 0; d -= 1) {
    const progress = (days - 1 - d) / Math.max(days - 1, 1); // 0 -> 1
    const date = new Date(now.getTime() - d * 24 * 60 * 60 * 1000);
    const wave =
      Math.sin((d + seedOffset * 7) * 0.24) * 0.025 +
      Math.cos((d + seedOffset * 3) * 0.11) * 0.018;

    let factor = 1 + wave;

    if (pattern === 'genuine-low') {
      // Historically higher for most of the quarter, then drops sharply in last 10 days
      if (d === 0) {
        factor = 1.0;
      } else if (d <= 7) {
        factor = 1.01 + (d / 7) * 0.09 + wave * 0.3;
      } else if (d >= 35 && d <= 43) {
        // Brief earlier seasonal dip
        factor = 1.08 + wave * 0.4;
      } else {
        factor = 1.18 + (1 - progress) * 0.06 + wave;
      }
    } else if (pattern === 'inflated-trap') {
      // Price was actually lower 30–60 days ago, crept up before a "sale"
      if (d === 0) {
        factor = 1.0;
      } else if (d <= 14) {
        factor = 1.03 + wave * 0.3;
      } else if (d <= 55) {
        factor = 0.91 + wave * 0.5;
      } else {
        factor = 0.96 + wave * 0.6;
      }
    } else if (pattern === 'seasonal-dip') {
      // Steady price with White Friday / seasonal dip around day 20 and recent good drop
      if (d === 0) {
        factor = 1.0;
      } else if (d <= 10) {
        factor = 1.02 + (d / 10) * 0.06;
      } else if (d >= 25 && d <= 32) {
        factor = 0.98 + wave * 0.3;
      } else {
        factor = 1.11 + wave;
      }
    } else {
      // Fair price with normal minor fluctuations
      factor = d === 0 ? 1.0 : 1.02 + wave * 1.1;
    }

    // Record best retailer plus 1–2 competitors every 3rd day (and all retailers on today + weekly checkpoints)
    retailers.forEach((offer, idx) => {
      const shouldStore = d === 0 || idx === 0 || d % 3 === 0;
      if (!shouldStore) return;

      const retailerJitter =
        d === 0
          ? 1
          : 1 + Math.sin((d + idx * 11 + seedOffset) * 0.31) * 0.015;
      const pointPrice =
        d === 0
          ? Math.round(offer.price)
          : Math.max(25, Math.round(offer.price * factor * retailerJitter));

      records.push({
        retailer: offer.retailer,
        price: pointPrice,
        originalPrice: Math.max(
          Math.round(offer.originalPrice || pointPrice),
          pointPrice
        ),
        recordedAt: date
      });
    });
  }

  return records;
}

module.exports = { computeProductAnalytics, extractDailyMinPrices, generateHistoricalSeries };

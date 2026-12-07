/**
 * Chart.js visualizations for PriceTrail.
 * Supports AED / USD currency formatting and optional per-retailer multi-line overlays.
 * Uses locally vendored /vendor/chart.umd.min.js so charts render cleanly in Airplane Mode.
 */
const activeCharts = new Map();
const USD_RATE = 3.67;

export const RETAILER_COLORS = {
  'Amazon.ae': '#D97706',
  Noon: '#0B875B',
  'Sharaf DG': '#7C3AED',
  Jumbo: '#0284C7',
  'Carrefour UAE': '#DB2777',
  'Virgin Megastore': '#DC2626'
};

const FALLBACK_PALETTE = ['#0B875B', '#D97706', '#7C3AED', '#0284C7', '#DB2777', '#DC2626'];

export function getRetailerColor(name, idx = 0) {
  return RETAILER_COLORS[name] || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length];
}

function convertAmount(aedValue, currency = 'AED') {
  const num = Number(aedValue) || 0;
  if (currency === 'USD') {
    return Math.round(num / USD_RATE);
  }
  return Math.round(num);
}

function formatChartMoney(val, currency = 'AED') {
  const rounded = Math.round(Number(val) || 0).toLocaleString();
  return currency === 'USD' ? `$${rounded}` : `AED ${rounded}`;
}

export function destroyChart(canvasId) {
  const prev = activeCharts.get(canvasId);
  if (prev) {
    prev.destroy();
    activeCharts.delete(canvasId);
  }
}

export function renderPriceHistoryChart(
  canvas,
  historySummary,
  { targetPrice = null, showRetailers = false, currency = 'AED' } = {}
) {
  if (!canvas || typeof window.Chart === 'undefined') return null;

  destroyChart(canvas.id);

  const series = (historySummary && historySummary.series) || [];
  const rawDates = series.map((pt) => pt.date);
  const labels = rawDates.map((dateStr) => {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  });

  const values = series.map((pt) => convertAmount(pt.price, currency));
  const avgValue = convertAmount(historySummary ? historySummary.avg : 0, currency);

  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 240);
  gradient.addColorStop(0, 'rgba(27, 77, 255, 0.16)');
  gradient.addColorStop(1, 'rgba(27, 77, 255, 0.01)');

  const datasets = [
    {
      label: `Best store price (${currency})`,
      data: values,
      borderColor: '#1B4DFF',
      backgroundColor: showRetailers ? 'transparent' : gradient,
      borderWidth: showRetailers ? 2.6 : 2.5,
      fill: !showRetailers,
      tension: 0.25,
      pointRadius: series.length <= 35 ? 2.2 : 0,
      pointHoverRadius: 5,
      pointHoverBackgroundColor: '#1B4DFF',
      pointHoverBorderColor: '#FFFFFF',
      pointHoverBorderWidth: 2
    },
    {
      label: `${historySummary.days}-day average`,
      data: labels.map(() => avgValue),
      borderColor: '#5A6478',
      borderWidth: 1.4,
      borderDash: [5, 5],
      pointRadius: 0,
      fill: false
    }
  ];

  const allY = [...values, avgValue];
  const activeRetailerLegend = [];

  if (showRetailers && historySummary && historySummary.byRetailer) {
    const retailerNames = Object.keys(historySummary.byRetailer).sort();
    retailerNames.forEach((name, idx) => {
      const pts = historySummary.byRetailer[name] || [];
      if (pts.length === 0) return;

      const dateMap = new Map(pts.map((p) => [p.date, convertAmount(p.price, currency)]));
      const aligned = rawDates.map((d) => (dateMap.has(d) ? dateMap.get(d) : null));
      aligned.forEach((v) => {
        if (v !== null) allY.push(v);
      });

      const color = getRetailerColor(name, idx);
      activeRetailerLegend.push({ name, color });

      datasets.push({
        label: name,
        data: aligned,
        borderColor: color,
        backgroundColor: 'transparent',
        borderWidth: 1.8,
        spanGaps: true,
        tension: 0.22,
        pointRadius: 0,
        pointHoverRadius: 4,
        fill: false
      });
    });
  }

  if (targetPrice && Number(targetPrice) > 0) {
    const convertedTarget = convertAmount(targetPrice, currency);
    allY.push(convertedTarget);
    datasets.push({
      label: `Your target (${formatChartMoney(convertedTarget, currency)})`,
      data: labels.map(() => convertedTarget),
      borderColor: '#C94A1A',
      borderWidth: 2,
      borderDash: [7, 4],
      pointRadius: 0,
      fill: false
    });
  }

  const minVal = Math.min(...allY);
  const maxVal = Math.max(...allY);
  const pad = Math.max(currency === 'USD' ? 8 : 20, Math.round((maxVal - minVal) * 0.14));

  const chart = new window.Chart(ctx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: '#121826',
          titleColor: '#FFFFFF',
          bodyColor: '#E2E8F0',
          padding: 11,
          cornerRadius: 6,
          displayColors: true,
          callbacks: {
            title(items) {
              const idx = items[0] ? items[0].dataIndex : 0;
              const pt = series[idx];
              if (!pt) return '';
              return showRetailers
                ? `${items[0].label} — Store comparison`
                : `${items[0].label} — Best at ${pt.retailer}`;
            },
            label(context) {
              if (context.parsed.y === null || context.parsed.y === undefined) return null;
              return ` ${context.dataset.label}: ${formatChartMoney(context.parsed.y, currency)}`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: '#5A6478',
            maxTicksLimit: 7,
            font: { family: "'IBM Plex Sans', sans-serif", size: 11 }
          }
        },
        y: {
          suggestedMin: Math.max(0, minVal - pad),
          suggestedMax: maxVal + pad,
          grid: { color: '#EDF0F6' },
          border: { display: false },
          ticks: {
            color: '#5A6478',
            font: { family: "'IBM Plex Sans', sans-serif", size: 11 },
            callback(val) {
              return formatChartMoney(val, currency);
            }
          }
        }
      }
    }
  });

  activeCharts.set(canvas.id, chart);
  return { chart, activeRetailerLegend };
}

export function renderSpotlightSparkline(
  canvas,
  historySummary,
  isInflated = false,
  currency = 'AED'
) {
  if (!canvas || typeof window.Chart === 'undefined') return null;

  destroyChart(canvas.id);

  const series = (historySummary && historySummary.series) || [];
  const values = series.map((pt) => convertAmount(pt.price, currency));
  const avgVal = convertAmount(historySummary ? historySummary.avg : 0, currency);
  const labels = series.map((pt) => pt.date);
  const stroke = isInflated ? '#C94A1A' : '#0B875B';
  const fillBg = isInflated ? 'rgba(201, 74, 26, 0.12)' : 'rgba(11, 135, 91, 0.12)';

  const ctx = canvas.getContext('2d');
  const chart = new window.Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          data: values,
          borderColor: stroke,
          backgroundColor: fillBg,
          borderWidth: 2.2,
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          pointHoverRadius: 4
        },
        {
          data: values.map(() => avgVal),
          borderColor: '#94A3B8',
          borderWidth: 1.2,
          borderDash: [4, 4],
          pointRadius: 0,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#121826',
          displayColors: false,
          callbacks: {
            label(ctxItem) {
              return formatChartMoney(ctxItem.parsed.y, currency);
            }
          }
        }
      },
      scales: {
        x: { display: false },
        y: { display: false }
      }
    }
  });

  activeCharts.set(canvas.id, chart);
  return chart;
}

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/* ---------------- 1. Vendor Chart.js ---------------- */
function copyChartJs() {
  const src = path.join(ROOT, 'node_modules', 'chart.js', 'dist', 'chart.umd.min.js');
  const destDir = path.join(PUBLIC_DIR, 'vendor');
  ensureDir(destDir);
  fs.copyFileSync(src, path.join(destDir, 'chart.umd.min.js'));
}

/* ---------------- 2. Local Offline Fonts ---------------- */
function copyFonts() {
  const fontsDir = path.join(PUBLIC_DIR, 'fonts');
  const cssDir = path.join(PUBLIC_DIR, 'css');
  ensureDir(fontsDir);
  ensureDir(cssDir);

  const fontFiles = [
    {
      pkg: '@fontsource/bricolage-grotesque',
      family: 'Bricolage Grotesque',
      weights: [500, 600, 700, 800],
      prefix: 'bricolage-grotesque'
    },
    {
      pkg: '@fontsource/ibm-plex-sans',
      family: 'IBM Plex Sans',
      weights: [400, 500, 600, 700],
      prefix: 'ibm-plex-sans'
    }
  ];

  const cssRules = [];
  for (const font of fontFiles) {
    for (const weight of font.weights) {
      const filename = `${font.prefix}-latin-${weight}-normal.woff2`;
      const src = path.join(ROOT, 'node_modules', ...font.pkg.split('/'), 'files', filename);
      const dest = path.join(fontsDir, filename);
      fs.copyFileSync(src, dest);
      cssRules.push(`@font-face {
  font-family: '${font.family}';
  font-style: normal;
  font-display: swap;
  font-weight: ${weight};
  src: url('/fonts/${filename}') format('woff2');
}`);
    }
  }

  fs.writeFileSync(path.join(cssDir, 'fonts.css'), cssRules.join('\n\n') + '\n', 'utf8');
}

/* ---------------- 3. Pure-Node Anti-Aliased PNG PWA Icons ---------------- */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([lenBuf, body, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function roundedRectSDF(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - (hw - r);
  const qy = Math.abs(y - cy) - (hh - r);
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function renderBrandIconPng(size, { maskable = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = size / 512;

  // Brand colors
  const bg = [27, 77, 255]; // #1B4DFF electric cobalt
  const bgDeep = [18, 24, 38]; // #121826 slate ink subtle accent
  const white = [255, 255, 255];
  const emerald = [16, 185, 129]; // price-drop target dot
  const guide = [130, 162, 255]; // faint target guide line

  // Polyline coordinates in 512x512 space (price trail descending to a genuine low)
  const pad = maskable ? 0.12 : 0.0;
  const mapCoord = (v) => 256 + (v - 256) * (1 - pad * 1.4);

  const pts = [
    [mapCoord(108), mapCoord(196)],
    [mapCoord(188), mapCoord(164)],
    [mapCoord(258), mapCoord(248)],
    [mapCoord(326), mapCoord(212)],
    [mapCoord(396), mapCoord(328)]
  ];
  const targetY = mapCoord(328);
  const strokeHalf = (maskable ? 19 : 22) * scale;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const ux = x / scale;
      const uy = y / scale;

      // Background mask (rounded square for regular icon, full-bleed for maskable)
      let bgAlpha = 1;
      if (!maskable) {
        const dRect = roundedRectSDF(ux, uy, 256, 256, 244, 244, 108);
        bgAlpha = Math.max(0, Math.min(1, 0.5 - dRect * scale));
      }

      if (bgAlpha <= 0.001) {
        continue;
      }

      // Subtle diagonal architectural tone from cobalt to slightly deeper cobalt-ink
      const gradT = Math.max(0, Math.min(1, (ux * 0.35 + uy * 0.65) / 512));
      let r = Math.round(bg[0] * (1 - gradT * 0.28) + bgDeep[0] * (gradT * 0.28));
      let g = Math.round(bg[1] * (1 - gradT * 0.28) + bgDeep[1] * (gradT * 0.28));
      let b = Math.round(bg[2] * (1 - gradT * 0.28) + bgDeep[2] * (gradT * 0.28));

      // Subtle dashed target horizontal baseline
      if (ux >= mapCoord(108) && ux <= mapCoord(360)) {
        const dashPhase = Math.floor((ux - mapCoord(108)) / 24) % 2 === 0;
        if (dashPhase) {
          const dLine = Math.abs(uy - targetY) * scale;
          const aLine = Math.max(0, Math.min(1, 1 - Math.max(0, dLine - 3.5 * scale))) * 0.55;
          r = Math.round(r * (1 - aLine) + guide[0] * aLine);
          g = Math.round(g * (1 - aLine) + guide[1] * aLine);
          b = Math.round(b * (1 - aLine) + guide[2] * aLine);
        }
      }

      // Main crisp white price-trail polyline
      let minDist = Infinity;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const d = distToSegment(ux, uy, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        if (d < minDist) minDist = d;
      }
      const distPx = minDist * scale;
      const lineAlpha = Math.max(0, Math.min(1, 0.5 + (strokeHalf - distPx)));
      if (lineAlpha > 0) {
        r = Math.round(r * (1 - lineAlpha) + white[0] * lineAlpha);
        g = Math.round(g * (1 - lineAlpha) + white[1] * lineAlpha);
        b = Math.round(b * (1 - lineAlpha) + white[2] * lineAlpha);
      }

      // Target-hit node (white halo + emerald core) at final vertex
      const endX = pts[pts.length - 1][0];
      const endY = pts[pts.length - 1][1];
      const dEnd = Math.hypot(ux - endX, uy - endY) * scale;
      const haloR = (maskable ? 36 : 42) * scale;
      const coreR = (maskable ? 20 : 24) * scale;

      const haloAlpha = Math.max(0, Math.min(1, 0.5 + (haloR - dEnd)));
      if (haloAlpha > 0) {
        r = Math.round(r * (1 - haloAlpha) + white[0] * haloAlpha);
        g = Math.round(g * (1 - haloAlpha) + white[1] * haloAlpha);
        b = Math.round(b * (1 - haloAlpha) + white[2] * haloAlpha);
      }

      const coreAlpha = Math.max(0, Math.min(1, 0.5 + (coreR - dEnd)));
      if (coreAlpha > 0) {
        r = Math.round(r * (1 - coreAlpha) + emerald[0] * coreAlpha);
        g = Math.round(g * (1 - coreAlpha) + emerald[1] * coreAlpha);
        b = Math.round(b * (1 - coreAlpha) + emerald[2] * coreAlpha);
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = Math.round(bgAlpha * 255);
    }
  }

  return encodePng(size, size, rgba);
}

function createIcons() {
  const iconsDir = path.join(PUBLIC_DIR, 'icons');
  ensureDir(iconsDir);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <defs>
    <linearGradient id="pt-bg" x1="40" y1="20" x2="472" y2="492" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1B4DFF"/>
      <stop offset="100%" stop-color="#1436B8"/>
    </linearGradient>
  </defs>
  <rect x="12" y="12" width="488" height="488" rx="108" fill="url(#pt-bg)"/>
  <line x1="108" y1="328" x2="360" y2="328" stroke="#9BB6FF" stroke-width="10" stroke-dasharray="18 16" stroke-linecap="round"/>
  <polyline points="108,196 188,164 258,248 326,212 396,328" stroke="#FFFFFF" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="396" cy="328" r="42" fill="#FFFFFF"/>
  <circle cx="396" cy="328" r="24" fill="#10B981"/>
</svg>
`;
  fs.writeFileSync(path.join(iconsDir, 'icon.svg'), svg, 'utf8');
  fs.writeFileSync(path.join(iconsDir, 'icon-192.png'), renderBrandIconPng(192));
  fs.writeFileSync(path.join(iconsDir, 'icon-512.png'), renderBrandIconPng(512));
  fs.writeFileSync(
    path.join(iconsDir, 'icon-maskable-512.png'),
    renderBrandIconPng(512, { maskable: true })
  );
  fs.writeFileSync(path.join(iconsDir, 'apple-touch-icon.png'), renderBrandIconPng(180));
}

/* ---------------- 4. Crisp Local Editorial Product Illustrations ---------------- */
function buildProductSvg({ brand, code, accent, kind }) {
  const artworkByKind = {
    headphones: `
      <path d="M132 184 C132 104 268 104 268 184" stroke="#121826" stroke-width="14" stroke-linecap="round" fill="none"/>
      <path d="M142 184 C142 118 258 118 258 184" stroke="${accent}" stroke-width="4" stroke-linecap="round" fill="none" opacity="0.5"/>
      <rect x="112" y="166" width="38" height="76" rx="18" fill="#121826"/>
      <rect x="122" y="178" width="12" height="52" rx="6" fill="#2A354D"/>
      <rect x="250" y="166" width="38" height="76" rx="18" fill="#121826"/>
      <rect x="266" y="178" width="12" height="52" rx="6" fill="#2A354D"/>
      <circle cx="131" cy="204" r="6" fill="${accent}"/>
      <circle cx="269" cy="204" r="6" fill="${accent}"/>`,
    earbuds: `
      <rect x="132" y="118" width="136" height="114" rx="34" fill="#FFFFFF" stroke="#121826" stroke-width="5"/>
      <line x1="134" y1="164" x2="266" y2="164" stroke="#DCE1EB" stroke-width="3"/>
      <rect x="176" y="156" width="48" height="8" rx="4" fill="#CBD3E1"/>
      <circle cx="200" cy="186" r="5" fill="#0B875B"/>
      <rect x="158" y="102" width="22" height="44" rx="10" fill="#121826"/>
      <circle cx="169" cy="108" r="14" fill="#FFFFFF" stroke="#121826" stroke-width="4"/>
      <rect x="220" y="102" width="22" height="44" rx="10" fill="#121826"/>
      <circle cx="231" cy="108" r="14" fill="#FFFFFF" stroke="#121826" stroke-width="4"/>`,
    phone: `
      <rect x="148" y="84" width="104" height="184" rx="22" fill="#121826"/>
      <rect x="156" y="92" width="88" height="168" rx="15" fill="#FFFFFF"/>
      <rect x="184" y="99" width="32" height="7" rx="3.5" fill="#121826"/>
      <rect x="166" y="120" width="68" height="54" rx="8" fill="${accent}" opacity="0.14"/>
      <polyline points="174,162 192,148 206,154 226,132" stroke="${accent}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="166" y="186" width="46" height="8" rx="4" fill="#121826"/>
      <rect x="166" y="202" width="68" height="6" rx="3" fill="#CBD3E1"/>
      <rect x="166" y="216" width="54" height="6" rx="3" fill="#CBD3E1"/>
      <circle cx="176" cy="240" r="7" fill="${accent}"/>`,
    laptop: `
      <rect x="106" y="96" width="188" height="124" rx="12" fill="#121826"/>
      <rect x="115" y="105" width="170" height="106" rx="6" fill="#FFFFFF"/>
      <rect x="128" y="120" width="76" height="10" rx="4" fill="#121826"/>
      <rect x="128" y="138" width="52" height="7" rx="3" fill="#CBD3E1"/>
      <polyline points="130,192 166,174 198,182 232,148 268,136" stroke="${accent}" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="268" cy="136" r="6" fill="${accent}"/>
      <path d="M84 226 H316 L306 240 H94 Z" fill="#CBD3E1" stroke="#121826" stroke-width="3"/>
      <rect x="178" y="226" width="44" height="5" rx="2" fill="#5A6478"/>`,
    monitor: `
      <rect x="92" y="90" width="216" height="130" rx="10" fill="#121826"/>
      <rect x="101" y="99" width="198" height="110" rx="5" fill="#FFFFFF"/>
      <rect x="114" y="112" width="70" height="84" rx="6" fill="#EDF0F6"/>
      <rect x="194" y="112" width="92" height="84" rx="6" fill="${accent}" opacity="0.12"/>
      <polyline points="204,178 224,158 246,166 274,128" stroke="${accent}" stroke-width="4" fill="none" stroke-linecap="round"/>
      <rect x="188" y="220" width="24" height="28" fill="#5A6478"/>
      <rect x="148" y="246" width="104" height="10" rx="5" fill="#121826"/>`,
    watch: `
      <rect x="174" y="72" width="52" height="52" rx="10" fill="#3B455E"/>
      <rect x="174" y="216" width="52" height="52" rx="10" fill="#3B455E"/>
      <rect x="144" y="112" width="112" height="116" rx="28" fill="#121826"/>
      <rect x="155" y="123" width="90" height="94" rx="20" fill="#FFFFFF"/>
      <rect x="256" y="144" width="10" height="26" rx="4" fill="#5A6478"/>
      <circle cx="200" cy="170" r="30" stroke="#EDF0F6" stroke-width="8" fill="none"/>
      <path d="M200 140 A30 30 0 1 1 174 185" stroke="${accent}" stroke-width="8" stroke-linecap="round" fill="none"/>
      <circle cx="200" cy="170" r="6" fill="#121826"/>`,
    vacuum: `
      <line x1="234" y1="88" x2="176" y2="232" stroke="#121826" stroke-width="10" stroke-linecap="round"/>
      <line x1="234" y1="88" x2="176" y2="232" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
      <rect x="210" y="92" width="52" height="32" rx="14" transform="rotate(22 236 108)" fill="#121826"/>
      <circle cx="222" cy="108" r="10" fill="${accent}"/>
      <rect x="134" y="226" width="84" height="20" rx="8" fill="#121826"/>
      <line x1="138" y1="246" x2="214" y2="246" stroke="#0B875B" stroke-width="4" stroke-linecap="round"/>`,
    espresso: `
      <rect x="132" y="92" width="136" height="160" rx="14" fill="#FFFFFF" stroke="#121826" stroke-width="5"/>
      <rect x="132" y="92" width="136" height="44" rx="12" fill="#121826"/>
      <circle cx="200" cy="114" r="12" fill="#FFFFFF"/>
      <line x1="200" y1="114" x2="207" y2="108" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>
      <rect x="176" y="148" width="48" height="14" rx="5" fill="#5A6478"/>
      <rect x="168" y="188" width="44" height="38" rx="8" fill="${accent}" opacity="0.2" stroke="#121826" stroke-width="3"/>
      <path d="M212 198 H222 C228 198 228 214 222 214 H212" stroke="#121826" stroke-width="3" fill="none"/>
      <rect x="144" y="232" width="112" height="12" rx="4" fill="#CBD3E1"/>`,
    handheld: `
      <rect x="88" y="122" width="224" height="104" rx="28" fill="#121826"/>
      <rect x="88" y="122" width="42" height="104" rx="22" fill="#FFFFFF" stroke="#121826" stroke-width="4"/>
      <rect x="270" y="122" width="42" height="104" rx="22" fill="#FFFFFF" stroke="#121826" stroke-width="4"/>
      <rect x="138" y="132" width="124" height="84" rx="6" fill="#FFFFFF"/>
      <rect x="148" y="142" width="104" height="64" rx="4" fill="${accent}" opacity="0.14"/>
      <circle cx="109" cy="158" r="9" fill="#121826"/>
      <circle cx="291" cy="186" r="9" fill="#121826"/>
      <circle cx="291" cy="152" r="5" fill="${accent}"/>`,
    console: `
      <path d="M168 86 L232 94 L224 252 L176 252 Z" fill="#121826"/>
      <path d="M152 84 C164 140 162 204 156 252 H174 L176 92 Z" fill="#FFFFFF" stroke="#121826" stroke-width="4"/>
      <path d="M248 84 C236 140 238 204 244 252 H226 L224 92 Z" fill="#FFFFFF" stroke="#121826" stroke-width="4"/>
      <line x1="175" y1="100" x2="175" y2="238" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
      <rect x="144" y="252" width="112" height="8" rx="4" fill="#5A6478"/>`,
    powerbank: `
      <rect x="146" y="88" width="108" height="168" rx="18" fill="#121826"/>
      <rect x="160" y="106" width="80" height="58" rx="8" fill="#1E293B"/>
      <text x="200" y="140" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="22" font-weight="700">250W</text>
      <rect x="166" y="182" width="68" height="10" rx="5" fill="${accent}"/>
      <rect x="172" y="206" width="22" height="8" rx="4" fill="#94A3B8"/>
      <rect x="206" y="206" width="22" height="8" rx="4" fill="#94A3B8"/>`,
    airfryer: `
      <rect x="136" y="92" width="128" height="158" rx="28" fill="#121826"/>
      <rect x="150" y="108" width="100" height="36" rx="12" fill="#1E293B"/>
      <text x="200" y="132" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="16" font-weight="700">200°C</text>
      <rect x="148" y="160" width="104" height="76" rx="16" fill="#2A354D"/>
      <rect x="184" y="176" width="32" height="44" rx="10" fill="${accent}"/>`,
    box: `
      <rect x="134" y="104" width="132" height="132" rx="18" fill="#FFFFFF" stroke="#121826" stroke-width="5"/>
      <polyline points="154,196 184,166 206,182 246,136" stroke="${accent}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="246" cy="136" r="8" fill="#0B875B"/>`
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" fill="none">
  <rect width="400" height="300" fill="#EDF0F6"/>
  <g opacity="0.45">
    <line x1="0" y1="60" x2="400" y2="60" stroke="#DCE1EB" stroke-width="1"/>
    <line x1="0" y1="120" x2="400" y2="120" stroke="#DCE1EB" stroke-width="1"/>
    <line x1="0" y1="180" x2="400" y2="180" stroke="#DCE1EB" stroke-width="1"/>
    <line x1="0" y1="240" x2="400" y2="240" stroke="#DCE1EB" stroke-width="1"/>
    <line x1="80" y1="0" x2="80" y2="300" stroke="#DCE1EB" stroke-width="1"/>
    <line x1="160" y1="0" x2="160" y2="300" stroke="#DCE1EB" stroke-width="1"/>
    <line x1="240" y1="0" x2="240" y2="300" stroke="#DCE1EB" stroke-width="1"/>
    <line x1="320" y1="0" x2="320" y2="300" stroke="#DCE1EB" stroke-width="1"/>
  </g>
  ${artworkByKind[kind] || artworkByKind.box}
  <text x="24" y="280" fill="#5A6478" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="600">${brand}</text>
  <text x="376" y="280" text-anchor="end" fill="#5A6478" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="500">${code}</text>
</svg>
`;
}

function createProductIllustrations() {
  const imgDir = path.join(PUBLIC_DIR, 'images', 'products');
  ensureDir(imgDir);

  const specs = [
    { slug: 'sony-wh-1000xm5-headphones', brand: 'Sony', code: 'WH-1000XM5', accent: '#1B4DFF', kind: 'headphones' },
    { slug: 'apple-airpods-pro-2-usbc', brand: 'Apple', code: 'AirPods Pro 2', accent: '#0B875B', kind: 'earbuds' },
    { slug: 'samsung-galaxy-s25-256gb', brand: 'Samsung', code: 'Galaxy S25', accent: '#1B4DFF', kind: 'phone' },
    { slug: 'iphone-16-pro-256gb', brand: 'Apple', code: 'iPhone 16 Pro', accent: '#C94A1A', kind: 'phone' },
    { slug: 'macbook-air-m3-13-16gb', brand: 'Apple', code: 'MacBook Air M3', accent: '#1B4DFF', kind: 'laptop' },
    { slug: 'lenovo-thinkpad-x1-carbon-g12', brand: 'Lenovo', code: 'ThinkPad X1 G12', accent: '#C94A1A', kind: 'laptop' },
    { slug: 'dell-ultrasharp-27-4k-u2723qe', brand: 'Dell', code: 'U2723QE 4K', accent: '#1B4DFF', kind: 'monitor' },
    { slug: 'lg-ultragear-27-qhd-180hz', brand: 'LG', code: 'UltraGear 180Hz', accent: '#0B875B', kind: 'monitor' },
    { slug: 'garmin-forerunner-265-amoled', brand: 'Garmin', code: 'Forerunner 265', accent: '#1B4DFF', kind: 'watch' },
    { slug: 'apple-watch-series-10-46mm', brand: 'Apple', code: 'Watch S10', accent: '#0B875B', kind: 'watch' },
    { slug: 'dyson-v12-detect-slim-absolute', brand: 'Dyson', code: 'V12 Slim', accent: '#1B4DFF', kind: 'vacuum' },
    { slug: 'breville-barista-express-espresso', brand: 'Breville', code: 'BES870', accent: '#C94A1A', kind: 'espresso' },
    { slug: 'nintendo-switch-oled-white', brand: 'Nintendo', code: 'Switch OLED', accent: '#C94A1A', kind: 'handheld' },
    { slug: 'sony-playstation-5-slim-disc', brand: 'Sony', code: 'PS5 Slim 1TB', accent: '#1B4DFF', kind: 'console' },
    { slug: 'anker-prime-27650-power-bank', brand: 'Anker', code: 'Prime 250W', accent: '#0B875B', kind: 'powerbank' },
    { slug: 'philips-airfryer-xxl-connected', brand: 'Philips', code: 'Airfryer 7.2L', accent: '#C94A1A', kind: 'airfryer' },
    // Category fallbacks for external API products when viewed offline
    { slug: 'fallback-audio', brand: 'PriceTrail', code: 'Audio', accent: '#1B4DFF', kind: 'headphones' },
    { slug: 'fallback-phone', brand: 'PriceTrail', code: 'Phones', accent: '#1B4DFF', kind: 'phone' },
    { slug: 'fallback-laptop', brand: 'PriceTrail', code: 'Laptops', accent: '#1B4DFF', kind: 'laptop' },
    { slug: 'fallback-monitor', brand: 'PriceTrail', code: 'Monitors', accent: '#1B4DFF', kind: 'monitor' },
    { slug: 'fallback-watch', brand: 'PriceTrail', code: 'Wearables', accent: '#1B4DFF', kind: 'watch' },
    { slug: 'fallback-home', brand: 'PriceTrail', code: 'Home', accent: '#1B4DFF', kind: 'espresso' },
    { slug: 'fallback-box', brand: 'PriceTrail', code: 'Catalog', accent: '#1B4DFF', kind: 'box' }
  ];

  for (const item of specs) {
    fs.writeFileSync(
      path.join(imgDir, `${item.slug}.svg`),
      buildProductSvg(item),
      'utf8'
    );
  }
}

/* ---------------- 5. Richer PWA Install UI PNG Screenshots ---------------- */
function fillRectRgba(rgba, width, height, x, y, w, h, color) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(width, Math.floor(x + w));
  const y1 = Math.min(height, Math.floor(y + h));
  for (let py = y0; py < y1; py += 1) {
    for (let px = x0; px < x1; px += 1) {
      const idx = (py * width + px) * 4;
      rgba[idx] = color[0];
      rgba[idx + 1] = color[1];
      rgba[idx + 2] = color[2];
      rgba[idx + 3] = color[3] ?? 255;
    }
  }
}

function drawPolylineRgba(rgba, width, height, pts, strokeRadius, color) {
  const minX = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0])) - strokeRadius - 2));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(...pts.map((p) => p[0])) + strokeRadius + 2));
  const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1])) - strokeRadius - 2));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(...pts.map((p) => p[1])) + strokeRadius + 2));

  for (let py = minY; py <= maxY; py += 1) {
    for (let px = minX; px <= maxX; px += 1) {
      let dMin = Infinity;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const d = distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        if (d < dMin) dMin = d;
      }
      const alpha = Math.max(0, Math.min(1, 0.5 + (strokeRadius - dMin)));
      if (alpha > 0) {
        const idx = (py * width + px) * 4;
        rgba[idx] = Math.round(rgba[idx] * (1 - alpha) + color[0] * alpha);
        rgba[idx + 1] = Math.round(rgba[idx + 1] * (1 - alpha) + color[1] * alpha);
        rgba[idx + 2] = Math.round(rgba[idx + 2] * (1 - alpha) + color[2] * alpha);
        rgba[idx + 3] = 255;
      }
    }
  }
}

function renderPreviewScreenshot(width, height, { mobile = false } = {}) {
  const rgba = Buffer.alloc(width * height * 4);
  const paper = [246, 247, 244, 255];
  const white = [255, 255, 255, 255];
  const rule = [220, 225, 235, 255];
  const tint = [237, 240, 246, 255];
  const ink = [18, 24, 38, 255];
  const cobalt = [27, 77, 255, 255];
  const drop = [11, 135, 91, 255];
  const warn = [201, 74, 26, 255];

  fillRectRgba(rgba, width, height, 0, 0, width, height, paper);
  // Top bar
  const topH = mobile ? 96 : 64;
  fillRectRgba(rgba, width, height, 0, 0, width, topH, white);
  fillRectRgba(rgba, width, height, 0, topH, width, 2, rule);
  fillRectRgba(rgba, width, height, 28, 18, 32, 32, cobalt);
  fillRectRgba(rgba, width, height, 72, 24, 120, 18, ink);
  fillRectRgba(rgba, width, height, width - 140, 18, 110, 32, cobalt);

  if (mobile) {
    // Spotlight chart card
    fillRectRgba(rgba, width, height, 24, 124, width - 48, 280, white);
    fillRectRgba(rgba, width, height, 44, 148, 140, 22, [231, 247, 240, 255]);
    fillRectRgba(rgba, width, height, 44, 186, 280, 24, ink);
    drawPolylineRgba(
      rgba,
      width,
      height,
      [
        [48, 270],
        [140, 252],
        [235, 286],
        [330, 264],
        [430, 342],
        [492, 360]
      ],
      3.5,
      drop
    );
    // Product ledger cards
    for (let row = 0; row < 2; row += 1) {
      const cy = 430 + row * 250;
      fillRectRgba(rgba, width, height, 24, cy, width - 48, 226, white);
      fillRectRgba(rgba, width, height, 24, cy, width - 48, 118, tint);
      fillRectRgba(rgba, width, height, 44, cy + 136, 260, 18, ink);
      fillRectRgba(rgba, width, height, 44, cy + 168, 120, 24, row === 0 ? drop : cobalt);
      fillRectRgba(rgba, width, height, width - 170, cy + 166, 126, 32, cobalt);
    }
  } else {
    // Hero left copy + right chart spotlight
    fillRectRgba(rgba, width, height, 48, 102, 420, 36, ink);
    fillRectRgba(rgba, width, height, 48, 152, 360, 28, ink);
    fillRectRgba(rgba, width, height, 48, 206, 480, 14, [90, 100, 120, 255]);
    fillRectRgba(rgba, width, height, 48, 252, 92, 32, ink);
    fillRectRgba(rgba, width, height, 150, 252, 92, 32, white);
    fillRectRgba(rgba, width, height, 252, 252, 140, 32, [231, 247, 240, 255]);

    // Spotlight chart card
    fillRectRgba(rgba, width, height, 660, 96, 572, 210, white);
    fillRectRgba(rgba, width, height, 684, 118, 160, 22, [231, 247, 240, 255]);
    fillRectRgba(rgba, width, height, 684, 152, 260, 20, ink);
    drawPolylineRgba(
      rgba,
      width,
      height,
      [
        [692, 212],
        [790, 196],
        [890, 228],
        [990, 214],
        [1095, 254],
        [1202, 276]
      ],
      3.5,
      cobalt
    );
    drawPolylineRgba(
      rgba,
      width,
      height,
      [
        [692, 262],
        [1202, 262]
      ],
      1.6,
      warn
    );

    // Filter sidebar + 3 product ledger cards
    fillRectRgba(rgba, width, height, 48, 336, 240, 344, white);
    fillRectRgba(rgba, width, height, 68, 360, 140, 18, ink);
    fillRectRgba(rgba, width, height, 68, 398, 200, 34, paper);
    fillRectRgba(rgba, width, height, 68, 448, 200, 34, paper);
    fillRectRgba(rgba, width, height, 68, 498, 200, 38, ink);

    for (let col = 0; col < 3; col += 1) {
      const cx = 312 + col * 314;
      fillRectRgba(rgba, width, height, cx, 336, 294, 344, white);
      fillRectRgba(rgba, width, height, cx, 336, 294, 168, tint);
      fillRectRgba(rgba, width, height, cx + 18, 522, 220, 18, ink);
      fillRectRgba(rgba, width, height, cx + 18, 558, 120, 26, col === 2 ? warn : drop);
      fillRectRgba(rgba, width, height, cx + 18, 616, 170, 38, cobalt);
    }
  }

  return encodePng(width, height, rgba);
}

function createPwaScreenshots() {
  const shotDir = path.join(PUBLIC_DIR, 'screenshots');
  ensureDir(shotDir);
  fs.writeFileSync(
    path.join(shotDir, 'desktop-wide.png'),
    renderPreviewScreenshot(1280, 720, { mobile: false })
  );
  fs.writeFileSync(
    path.join(shotDir, 'mobile-narrow.png'),
    renderPreviewScreenshot(540, 960, { mobile: true })
  );
}

function main() {
  copyChartJs();
  copyFonts();
  createIcons();
  createProductIllustrations();
  createPwaScreenshots();
  console.log('[PriceTrail] Static PWA assets prepared (Chart.js, local fonts, PNG icons, screenshots, product SVGs).');
}

main();

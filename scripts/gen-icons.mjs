// Renders the SplitMoney "S-split coin" mark to PNG/SVG icons with no dependencies (zlib PNG encoder + 4x4 supersampling).
// Geometry mirrors src/ui/logo.tsx (keep the two in sync). Usage: node scripts/gen-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (t) => Math.min(1, Math.max(0, t));

const BG = ['#0B1B4D', '#2563EB', '#06B6D4'].map(hex), MINT = ['#6EE7B7', '#10B981'].map(hex), WHITE = [255, 255, 255];
const ROT = (45 * Math.PI) / 180, CUT = 2.5; // half the channel width along the S-curve

/** sample(u,v) in logo units [0,100] -> [r,g,b,a] or null */
function render(size, sample, file) {
  const buf = Buffer.alloc(size * size * 4), S = 4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const c = sample(((x + (sx + 0.5) / S) / size) * 100, ((y + (sy + 0.5) / S) / size) * 100);
      if (c) { r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3]; }
    }
    const i = (y * size + x) * 4;
    buf[i + 3] = Math.round((a / (S * S)) * 255);
    if (a) { buf[i] = Math.round(r / a); buf[i + 1] = Math.round(g / a); buf[i + 2] = Math.round(b / a); }
  }
  writeFileSync(file, png(size, size, buf));
  console.log('wrote', file);
}

const bg = (u, v) => { const t = clamp((u + v) / 200); return [...(t < 0.6 ? lerp(BG[0], BG[1], t / 0.6) : lerp(BG[1], BG[2], (t - 0.6) / 0.4)), 1]; };
const inRounded = (u, v, r) => { const dx = Math.max(r - u, 0, u - (100 - r)), dy = Math.max(r - v, 0, v - (100 - r)); return dx * dx + dy * dy <= r * r; };
// Upright yin-yang split of a radius-30 coin: half A = left side minus the lower lobe, plus the upper lobe.
const sideA = (x, y) => (x < 50 && (x - 50) ** 2 + (y - 65) ** 2 > 225) || (x - 50) ** 2 + (y - 35) ** 2 <= 225;
const inCoin = (x, y) => (x - 50) ** 2 + (y - 50) ** 2 <= 900;
// Distance to the S-curve: right half of the upper lobe circle, then left half of the lower one.
const arcDist = (x, y, cy, right) =>
  (right ? x >= 50 : x <= 50) ? Math.abs(Math.hypot(x - 50, y - cy) - 15) : Infinity; // butt ends, like the SVG stroke
const sDist = (x, y) => Math.min(arcDist(x, y, 35, true), arcDist(x, y, 65, false));

/** The mark (ring + two halves), scaled by k around the centre. */
function mark(u, v, k, light = WHITE, mono = false) {
  const x0 = 50 + (u - 50) / k, y0 = 50 + (v - 50) / k;
  // undo rotate(45 50 50)
  const dx = x0 - 50, dy = y0 - 50;
  const x = 50 + dx * Math.cos(-ROT) - dy * Math.sin(-ROT), y = 50 + dx * Math.sin(-ROT) + dy * Math.cos(-ROT);
  if (inCoin(x, y) && sDist(x, y) > CUT) {
    if (sideA(x, y)) return [...light, 1];
    return mono ? [...light, 1] : [...lerp(MINT[0], MINT[1], clamp((u + v - 60) / 80)), 1];
  }
  const d = Math.hypot(x0 - 50, y0 - 50);
  if (Math.abs(d - 37) <= 1) return [...light, 0.22];
  return null;
}
const over = (top, base) => {
  if (!top) return base;
  if (!base || top[3] === 1) return top;
  const a = top[3];
  return [...base.slice(0, 3).map((b, i) => b * (1 - a) + top[i] * a), 1];
};

const out = 'public/icons/';
mkdirSync(out, { recursive: true });
const tile = (u, v) => (inRounded(u, v, 24) ? over(mark(u, v, 1), bg(u, v)) : null);
// Install / desktop icons: rounded tile on transparent.
render(512, tile, out + 'icon-512.png');
render(192, tile, out + 'icon-192.png');
// Android adaptive (maskable): full-bleed, mark inside the 80% safe circle.
render(512, (u, v) => over(mark(u, v, 0.74), bg(u, v)), out + 'maskable-512.png');
// iOS home screen: full-bleed opaque square (iOS rounds the corners itself).
render(180, (u, v) => over(mark(u, v, 0.92), bg(u, v)), out + 'apple-touch-icon.png');
// Android themed (monochrome) icon: white silhouette on transparent.
render(512, (u, v) => mark(u, v, 0.74, WHITE, true), out + 'monochrome-512.png');
render(32, tile, out + 'favicon-32.png');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1B4D"/><stop offset=".6" stop-color="#2563EB"/><stop offset="1" stop-color="#06B6D4"/></linearGradient><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6EE7B7"/><stop offset="1" stop-color="#10B981"/></linearGradient></defs><rect width="100" height="100" rx="24" fill="url(#b)"/><circle cx="50" cy="50" r="37" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2"/><linearGradient id="c" gradientUnits="userSpaceOnUse" x1="-20.71" y1="50" x2="120.71" y2="50"><stop offset="0" stop-color="#0B1B4D"/><stop offset=".6" stop-color="#2563EB"/><stop offset="1" stop-color="#06B6D4"/></linearGradient><g transform="rotate(45 50 50)"><path d="M50 20A30 30 0 0 0 50 80A15 15 0 0 1 50 50A15 15 0 0 0 50 20Z" fill="#fff"/><path d="M50 20A30 30 0 0 1 50 80A15 15 0 0 1 50 50A15 15 0 0 0 50 20Z" fill="url(#m)"/><path d="M50 20A15 15 0 0 1 50 50A15 15 0 0 0 50 80" fill="none" stroke="url(#c)" stroke-width="5"/></g></svg>`;
writeFileSync(out + 'favicon.svg', svg);
console.log('wrote', out + 'favicon.svg');

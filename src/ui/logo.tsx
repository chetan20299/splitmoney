import React, { useId } from 'react';

/**
 * SplitMoney mark: a coin split by an S-curve into two balanced halves (white + mint),
 * on a navy → royal → cyan tile. Geometry lives in a 100×100 box; scripts/gen-icons.mjs rasterises the same shapes.
 */
export const LOGO = {
  bg: ['#0B1B4D', '#2563EB', '#06B6D4'],
  light: '#FFFFFF',
  mint: ['#6EE7B7', '#10B981'],
  // Halves of a radius-30 coin centred at 50,50 (S-curve = two radius-15 arcs). Drawn upright, then rotated 45°.
  halfA: 'M50 20A30 30 0 0 0 50 80A15 15 0 0 1 50 50A15 15 0 0 0 50 20Z',
  halfB: 'M50 20A30 30 0 0 1 50 80A15 15 0 0 1 50 50A15 15 0 0 0 50 20Z',
  // The S-curve itself, stroked with the tile gradient to cut a uniform channel between the halves.
  cut: 'M50 20A15 15 0 0 1 50 50A15 15 0 0 0 50 80',
  cutWidth: 5,
  rotate: 45,
};
// Tile gradient expressed in the rotated (local) frame so the cut matches the background exactly.
const LOCAL_GRAD = { x1: 50 - 70.71, y1: 50, x2: 50 + 70.71, y2: 50 };

/** Static SVG markup (for PDFs and favicons). */
export const logoSvg = (size = 100, rx = 24) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${LOGO.bg[0]}"/><stop offset=".6" stop-color="${LOGO.bg[1]}"/><stop offset="1" stop-color="${LOGO.bg[2]}"/></linearGradient><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${LOGO.mint[0]}"/><stop offset="1" stop-color="${LOGO.mint[1]}"/></linearGradient></defs><rect width="100" height="100" rx="${rx}" fill="url(#b)"/><circle cx="50" cy="50" r="37" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2"/><linearGradient id="c" gradientUnits="userSpaceOnUse" x1="${LOCAL_GRAD.x1}" y1="50" x2="${LOCAL_GRAD.x2}" y2="50"><stop offset="0" stop-color="${LOGO.bg[0]}"/><stop offset=".6" stop-color="${LOGO.bg[1]}"/><stop offset="1" stop-color="${LOGO.bg[2]}"/></linearGradient><g transform="rotate(${LOGO.rotate} 50 50)"><path d="${LOGO.halfA}" fill="${LOGO.light}"/><path d="${LOGO.halfB}" fill="url(#m)"/><path d="${LOGO.cut}" fill="none" stroke="url(#c)" stroke-width="${LOGO.cutWidth}"/></g></svg>`;

const CSS = `
.sm-logo .sm-a,.sm-logo .sm-b,.sm-logo .sm-coin{transform-box:view-box;transform-origin:50px 50px}
.sm-intro .sm-a{animation:sm-a .9s cubic-bezier(.2,.9,.25,1.25) both}
.sm-intro .sm-b{animation:sm-b .9s cubic-bezier(.2,.9,.25,1.25) both}
.sm-intro .sm-ring{stroke-dasharray:233;animation:sm-ring 1.1s .25s ease-out both}
.sm-intro .sm-cut{animation:sm-fade .3s .65s both}
.sm-spin .sm-coin{animation:sm-spin 1.6s cubic-bezier(.65,0,.35,1) infinite}
.sm-spin .sm-ring{stroke-dasharray:58 175;animation:sm-orbit 1.6s linear infinite}
@keyframes sm-a{from{transform:translateX(-22px) rotate(-140deg);opacity:0}to{transform:none;opacity:1}}
@keyframes sm-b{from{transform:translateX(22px) rotate(-140deg);opacity:0}to{transform:none;opacity:1}}
@keyframes sm-ring{from{stroke-dashoffset:233}to{stroke-dashoffset:0}}
@keyframes sm-fade{from{opacity:0}to{opacity:1}}
@keyframes sm-spin{0%{transform:rotate(0)}60%,100%{transform:rotate(360deg)}}
@keyframes sm-orbit{to{stroke-dashoffset:-233}}
@media (prefers-reduced-motion:reduce){.sm-logo *{animation:none!important}}`;
let styled = false;
function ensureCss() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** animate: 'intro' assembles the halves once; 'spin' loops (loading). */
export function Logo({ size = 40, animate, tile = true }: { size?: number; animate?: 'intro' | 'spin'; tile?: boolean }) {
  ensureCss();
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={`sm-logo${animate ? ` sm-${animate}` : ''}`} role="img" aria-label="SplitMoney logo" style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={LOGO.bg[0]} /><stop offset="0.6" stopColor={LOGO.bg[1]} /><stop offset="1" stopColor={LOGO.bg[2]} />
        </linearGradient>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={LOGO.mint[0]} /><stop offset="1" stopColor={LOGO.mint[1]} />
        </linearGradient>
        <linearGradient id={`${id}c`} gradientUnits="userSpaceOnUse" {...LOCAL_GRAD}>
          <stop offset="0" stopColor={LOGO.bg[0]} /><stop offset="0.6" stopColor={LOGO.bg[1]} /><stop offset="1" stopColor={LOGO.bg[2]} />
        </linearGradient>
      </defs>
      {tile && <rect width="100" height="100" rx="24" fill={`url(#${id}b)`} />}
      <circle className="sm-ring" cx="50" cy="50" r="37" fill="none" stroke={tile ? '#fff' : LOGO.bg[1]} strokeOpacity={tile ? 0.22 : 0.35} strokeWidth="2" strokeLinecap="round" />
      <g className="sm-coin">
        <g transform={`rotate(${LOGO.rotate} 50 50)`}>
          <path className="sm-a" d={LOGO.halfA} fill={tile ? LOGO.light : LOGO.bg[1]} />
          <path className="sm-b" d={LOGO.halfB} fill={`url(#${id}m)`} />
          {tile && <path className="sm-cut" d={LOGO.cut} fill="none" stroke={`url(#${id}c)`} strokeWidth={LOGO.cutWidth} />}
        </g>
      </g>
    </svg>
  );
}

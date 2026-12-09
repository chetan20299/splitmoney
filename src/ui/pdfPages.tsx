// Shows the real PDF file as A4 pages (rendered by pdf.js), exactly what gets shared or printed.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useTheme, type, space } from './theme';
import { Button } from './kit';

const w = window as any;
let engine: Promise<any> | null = null;
/** pdf.js is served as static files (public/pdfjs) and loaded on demand; the service worker keeps it offline. */
export const loadPdfjs = (): Promise<any> => (engine ??= new Promise((ok, bad) => {
  if (w.__pdfjs) return ok(w.__pdfjs);
  const fail = () => { clearTimeout(t); engine = null; s.remove(); bad(new Error('pdf.js could not load')); };
  const t = setTimeout(fail, 90000);
  window.addEventListener('pdfjs-ready', () => { clearTimeout(t); ok(w.__pdfjs); }, { once: true });
  const s = Object.assign(document.createElement('script'), { type: 'module', src: '/pdfjs/load.mjs' });
  s.onerror = fail;
  document.head.appendChild(s);
}));

type Page = { url: string; ratio: number };
const A4 = 297 / 210;

export const MAX_ZOOM = 3;

/** Two-finger pinch (and ctrl/trackpad wheel) zoom on the scroll box, keeping the point under the fingers in place. */
function usePinchZoom(zoom: number, onZoom: (z: number) => void) {
  const box = useRef<HTMLDivElement>(null);
  const cur = useRef(zoom);
  useEffect(() => { cur.current = zoom; }, [zoom]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let start = 0, z0 = 1;
    const apply = (z: number, cx: number, cy: number) => {
      z = Math.min(MAX_ZOOM, Math.max(1, z));
      const k = z / cur.current;
      if (Math.abs(k - 1) < 0.01) return;
      const r = el.getBoundingClientRect(), mx = cx - r.left, my = cy - r.top;
      const left = (el.scrollLeft + mx) * k - mx, top = (el.scrollTop + my) * k - my;
      cur.current = z; onZoom(z);
      requestAnimationFrame(() => { el.scrollLeft = left; el.scrollTop = top; });
    };
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const down = (e: TouchEvent) => { if (e.touches.length === 2) { start = dist(e.touches); z0 = cur.current; } };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !start) return;
      e.preventDefault(); // stop the browser zooming the whole app
      apply(z0 * dist(e.touches) / start, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
    };
    const up = (e: TouchEvent) => { if (e.touches.length < 2) start = 0; };
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); apply(cur.current * Math.exp(-e.deltaY / 200), e.clientX, e.clientY); };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { el.removeEventListener('touchstart', down); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', up); el.removeEventListener('wheel', wheel); };
  }, [onZoom]);
  return box;
}

export function PdfPages({ file, zoom, onZoom }: { file: File | null; zoom: number; onZoom: (z: number) => void }) {
  const c = useTheme();
  const box = usePinchZoom(zoom, onZoom);
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState<Page[]>([]);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState<'' | 'offline' | 'error'>('');
  const [phase, setPhase] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!file || !width) return;
    let alive = true;
    const urls: string[] = [];
    (async () => {
      try {
        setPhase(w.__pdfjs ? 'Opening the PDF…' : 'Getting the page viewer ready (first time only)…');
        const lib = await loadPdfjs();
        if (!alive) return;
        setPages([]); setFailed(''); setPhase('Opening the PDF…'); // new file or new width: start over
        const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
        const doc = await task.promise;
        if (!alive) return void task.destroy(); // pdf.js 6: the loading task owns the document
        setTotal(doc.numPages);
        // Sharp at 2× zoom on retina screens, capped so long reports stay light on memory.
        const px = Math.min(2400, Math.round(width * (window.devicePixelRatio || 1) * 2));
        for (let i = 1; i <= doc.numPages && alive; i++) {
          setPhase(`Drawing page ${i} of ${doc.numPages}…`);
          const page = await doc.getPage(i);
          const vp = page.getViewport({ scale: px / page.getViewport({ scale: 1 }).width });
          const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(vp.width), height: Math.round(vp.height) });
          await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
          const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/png'));
          page.cleanup(); canvas.width = canvas.height = 0;
          if (!alive || !blob) break;
          const url = URL.createObjectURL(blob); urls.push(url);
          setPages((p) => [...p, { url, ratio: vp.height / vp.width }]);
        }
        task.destroy();
      } catch (e) { console.warn(e); if (alive) setFailed(navigator.onLine ? 'error' : 'offline'); }
    })();
    return () => { alive = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [file, width, attempt]);

  const pageW = Math.max(0, width - 2 * space.lg) * zoom;
  const waiting = !failed && pages.length < Math.max(1, total);
  return (
    <View style={{ flex: 1, backgroundColor: c.dark ? '#0A0F1C' : '#E2E8F0' }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <div ref={box} style={{ position: 'absolute', inset: 0, overflow: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', touchAction: 'pan-x pan-y' } as any}>
        <div style={{ width: pageW, padding: space.lg, boxSizing: 'content-box', display: 'flex', flexDirection: 'column', gap: space.lg, margin: zoom > 1 ? 0 : '0 auto' }}>
          {pages.map((p, i) => (
            <div key={p.url} style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
              <img src={p.url} alt={`Page ${i + 1}`} style={{ width: pageW, height: pageW * p.ratio, display: 'block', background: '#fff', borderRadius: 3, boxShadow: '0 2px 10px rgba(15,23,42,.18)' }} />
              <Text style={[type.caption, { color: c.sub }]}>Page {i + 1} of {total}</Text>
            </div>
          ))}
          {waiting && (
            <div className="sm-a4-skeleton" style={{ width: pageW, height: pageW * A4, background: '#fff', borderRadius: 3, boxShadow: '0 2px 10px rgba(15,23,42,.18)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              <ActivityIndicator color="#2563EB" size="large" />
              <Text style={[type.caption, { color: '#475569', textAlign: 'center', paddingHorizontal: space.lg }]} accessibilityLiveRegion="polite">{file ? phase || 'Opening the PDF…' : 'Creating your PDF…'}</Text>
            </div>
          )}
          {!!failed && (
            <View style={{ padding: space.xl, borderRadius: 12, backgroundColor: c.card, gap: space.sm }}>
              <Text style={[type.bodyStrong, { color: c.text }]}>{failed === 'offline' ? 'Preview needs internet the first time' : 'Preview could not load'}</Text>
              <Text style={[type.caption, { color: c.sub }]}>Your PDF file is ready. Use Share or Download below. {failed === 'offline' ? 'After one preview online, previews work offline too.' : ''}</Text>
              <Button title="Try again" variant="secondary" small onPress={() => { setFailed(''); setAttempt((a) => a + 1); }} />
            </View>
          )}
        </div>
      </div>
    </View>
  );
}

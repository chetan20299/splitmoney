// Shows the real PDF file as A4 pages (rendered by pdf.js), exactly what gets shared or printed.
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useTheme, type, space } from './theme';

const w = window as any;
let engine: Promise<any> | null = null;
/** pdf.js is served as static files (public/pdfjs) and loaded on demand; the service worker keeps it offline. */
export const loadPdfjs = (): Promise<any> => (engine ??= new Promise((ok, bad) => {
  if (w.__pdfjs) return ok(w.__pdfjs);
  const fail = () => { clearTimeout(t); engine = null; bad(new Error('pdf.js could not load')); };
  const t = setTimeout(fail, 20000);
  window.addEventListener('pdfjs-ready', () => { clearTimeout(t); ok(w.__pdfjs); }, { once: true });
  const s = Object.assign(document.createElement('script'), { type: 'module', src: '/pdfjs/load.mjs' });
  s.onerror = fail;
  document.head.appendChild(s);
}));

type Page = { url: string; ratio: number };
const A4 = 297 / 210;

export function PdfPages({ file, zoom }: { file: File | null; zoom: boolean }) {
  const c = useTheme();
  const [width, setWidth] = useState(0);
  const [pages, setPages] = useState<Page[]>([]);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!file || !width) return;
    let alive = true;
    const urls: string[] = [];
    (async () => {
      try {
        const lib = await loadPdfjs();
        if (!alive) return;
        setPages([]); setFailed(false); // new file or new width: start over
        const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        if (!alive) return void doc.destroy();
        setTotal(doc.numPages);
        // Sharp at 2× zoom on retina screens, capped so long reports stay light on memory.
        const px = Math.min(1800, Math.round(width * (window.devicePixelRatio || 1) * 1.6));
        for (let i = 1; i <= doc.numPages && alive; i++) {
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
        doc.destroy();
      } catch (e) { console.warn(e); if (alive) setFailed(true); }
    })();
    return () => { alive = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [file, width]);

  const pageW = Math.max(0, width - 2 * space.lg) * (zoom ? 2 : 1);
  const waiting = !failed && pages.length < Math.max(1, total);
  return (
    <View style={{ flex: 1, backgroundColor: c.dark ? '#0A0F1C' : '#E2E8F0' }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' } as any}>
        <div style={{ width: pageW, padding: space.lg, boxSizing: 'content-box', display: 'flex', flexDirection: 'column', gap: space.lg, margin: zoom ? 0 : '0 auto' }}>
          {pages.map((p, i) => (
            <div key={p.url} style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
              <img src={p.url} alt={`Page ${i + 1}`} style={{ width: pageW, height: pageW * p.ratio, display: 'block', background: '#fff', borderRadius: 3, boxShadow: '0 2px 10px rgba(15,23,42,.18)' }} />
              <Text style={[type.caption, { color: c.sub }]}>Page {i + 1} of {total}</Text>
            </div>
          ))}
          {waiting && <div className="sm-a4-skeleton" style={{ width: pageW, height: pageW * A4, background: '#fff', borderRadius: 3, boxShadow: '0 2px 10px rgba(15,23,42,.18)' }} />}
          {failed && (
            <View style={{ padding: space.xl, borderRadius: 12, backgroundColor: c.card, gap: 6 }}>
              <Text style={[type.bodyStrong, { color: c.text }]}>Preview is not available right now</Text>
              <Text style={[type.caption, { color: c.sub }]}>The page viewer downloads once, the first time you are online. Your PDF is ready: use Share or Download below.</Text>
            </View>
          )}
        </div>
      </div>
    </View>
  );
}

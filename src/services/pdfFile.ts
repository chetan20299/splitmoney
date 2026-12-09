// Builds a real A4 PDF file on the device from report blocks (no print dialog, works offline and in home-screen apps).
// jsPDF is imported lazily, so it costs nothing until the first report.
import type { Block } from './pdf';
import { BRAND } from '../config/brand';
import { UserError, getSelf } from '../db/repo';
import { useSettings } from '../state/settings';

const NAVY = '#172554', TEXT = '#0F172A', SUB = '#64748B', LINE = '#E2E8F0', ROW_A = '#F4F7FE', ROW_B = '#E3EBFB';
const CLS: Record<string, { color: string; bold?: boolean; center?: boolean }> = {
  g: { color: '#059669', bold: true }, red: { color: '#DC2626', bold: true }, b: { color: '#2563EB', bold: true },
  o: { color: '#D97706', bold: true }, muted: { color: SUB, center: true },
};
const M = { l: 14, r: 14, t: 16, b: 18 }; // page margins, mm

let assets: Promise<{ regular: string; bold: string; logo: string | null }> | null = null;
const b64 = (buf: ArrayBuffer) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const fetchB64 = (url: string) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url} ${r.status}`); return r.arrayBuffer(); }).then(b64);
/** Fonts (Noto Sans subset with ₹) and logo, fetched once; the service worker keeps them offline. */
const loadAssets = () => (assets ??= Promise.all([
  fetchB64('/fonts/NotoSans-400Regular.ttf'), fetchB64('/fonts/NotoSans-700Bold.ttf'), fetchB64('/icons/icon-192.png').catch(() => null),
]).then(([regular, bold, logo]) => ({ regular, bold, logo })).catch((e) => { assets = null; throw e; }));

/** Start loading jsPDF + fonts in the background (call when a screen with a PDF button opens). */
export const warmPdf = () => {
  import('jspdf').catch(() => {}); import('jspdf-autotable').catch(() => {}); loadAssets().catch(() => {});
  // Fetch the page viewer once in the background (the service worker keeps it), so the first preview is instant. Skipped on data saver.
  if (!(navigator as any).connection?.saveData) ['/pdfjs/pdf.min.mjs', '/pdfjs/pdf.worker.min.mjs'].forEach((u) => fetch(u).catch(() => {}));
};

export async function buildPdf(title: string, subtitle: string, blocks: Block[], generated: string): Promise<{ blob: Blob; pages: number }> {
  // The embedded font has no arrow glyph: draw “›” instead of “→” (interest entries, exchange routes).
  const fit = (t: string) => t.replace(/→/g, '›');
  title = fit(title); subtitle = fit(subtitle); blocks = JSON.parse(fit(JSON.stringify(blocks)));
  const [{ jsPDF }, { autoTable }, a] = await Promise.all([import('jspdf'), import('jspdf-autotable'), loadAssets()]).catch(() => {
    // Only fails if a file is missing: offline before first use, or the app was updated while open.
    throw new UserError(navigator.onLine ? 'SplitMoney was just updated. Close and reopen the app, then try again.' : 'Connect to the internet once to set up PDF reports, then they work offline.');
  });
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.addFileToVFS('NotoSans-Regular.ttf', a.regular); doc.addFont('NotoSans-Regular.ttf', 'Noto', 'normal');
  doc.addFileToVFS('NotoSans-Bold.ttf', a.bold); doc.addFont('NotoSans-Bold.ttf', 'Noto', 'bold');
  doc.setProperties({ title: `${BRAND.name} - ${title}`, creator: BRAND.name, subject: subtitle });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), CW = W - M.l - M.r;
  const font = (size: number, bold = false, color = TEXT) => { doc.setFont('Noto', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); };
  let y = M.t;
  const room = (h: number) => { if (y + h > H - M.b) { doc.addPage(); y = M.t; } };

  // Header: logo, title, subtitle | brand, date; navy rule.
  if (a.logo) doc.addImage(a.logo, 'PNG', M.l, y, 11, 11);
  const tx = M.l + (a.logo ? 14 : 0);
  font(9, true, NAVY); doc.text(BRAND.name, W - M.r, y + 3.5, { align: 'right' });
  font(6.5, false, SUB); const tag = doc.splitTextToSize(BRAND.tagline, 56); doc.text(tag, W - M.r, y + 6.8, { align: 'right' });
  font(7.5, false, SUB); doc.text(`Generated ${generated}`, W - M.r, y + 7.3 + tag.length * 2.8, { align: 'right' });
  font(16, true, NAVY); doc.text(doc.splitTextToSize(title, CW - 60)[0], tx, y + 5);
  font(8.5, false, SUB); const subLines = doc.splitTextToSize(subtitle, CW - 60 - (tx - M.l)); doc.text(subLines, tx, y + 10);
  y += Math.max(13, 7 + subLines.length * 3.8);
  doc.setDrawColor(NAVY); doc.setLineWidth(0.6); doc.line(M.l, y, W - M.r, y); y += 6;

  // Where to pay you (Settings → Receive payments). The UPI ID opens a UPI app when tapped on a phone.
  const { payUpi, payPhone } = useSettings.getState();
  if (payUpi || payPhone) {
    const who = getSelf()?.name ?? '';
    doc.setFillColor('#ECFDF5'); doc.setDrawColor('#059669'); doc.setLineWidth(0.3); doc.roundedRect(M.l, y, CW, 14, 2, 2, 'FD');
    font(7, true, '#059669'); doc.text(`PAY ${who.toUpperCase()}`.trim(), M.l + 4, y + 5);
    let x = M.l + 4;
    if (payUpi) {
      font(9.5, false, SUB); doc.text('UPI ID: ', x, y + 10.5); x += doc.getTextWidth('UPI ID: ');
      font(9.5, true, TEXT); doc.textWithLink(payUpi, x, y + 10.5, { url: `upi://pay?pa=${encodeURIComponent(payUpi)}&pn=${encodeURIComponent(who)}&cu=INR` }); x += doc.getTextWidth(payUpi) + 10;
    }
    if (payPhone) { font(9.5, false, SUB); doc.text('GPay / PhonePe / Paytm: ', x, y + 10.5); x += doc.getTextWidth('GPay / PhonePe / Paytm: '); font(9.5, true, TEXT); doc.text(payPhone, x, y + 10.5); }
    y += 20;
  }

  for (const b of blocks) {
    if (b.kind === 'page') {
      if (y > M.t + 1) { doc.addPage(); y = M.t; } // already at the top of a page: no empty page
      if (b.title) {
        font(15, true, NAVY); doc.text(doc.splitTextToSize(b.title, CW)[0], M.l, y + 5);
        doc.setDrawColor(NAVY); doc.setLineWidth(0.4); doc.line(M.l, y + 8.5, W - M.r, y + 8.5); y += 14;
      }
      continue;
    }
    if (b.kind === 'note') { font(8.5, false, SUB); const l = doc.splitTextToSize(b.text, CW); room(l.length * 4); doc.text(l, M.l, y + 3); y += l.length * 4 + 3; continue; }
    if (b.kind === 'table') {
      // Keep a table that fits on one page together (with its heading) instead of leaving one row on the next page.
      const est = 8 + 8 + Math.max(1, b.rows.length) * 8.2;
      if (est < H - M.t - M.b && y + est > H - M.b) { doc.addPage(); y = M.t; }
    }
    if (b.heading) { room(16); font(10, true, NAVY); doc.text(b.heading.toUpperCase(), M.l, y + 4, { charSpace: 0.2 }); y += 7.5; }
    if (b.kind === 'kv') {
      const per = Math.min(4, b.items.length), gap = 3, cw = (CW - gap * (per - 1)) / per, ch = 15;
      b.items.forEach(([k, v, cls], i) => {
        const col = i % per;
        if (col === 0) { if (i) y += ch + gap; room(ch); }
        const x = M.l + col * (cw + gap);
        doc.setDrawColor(LINE); doc.setLineWidth(0.3); doc.roundedRect(x, y, cw, ch, 2, 2, 'S');
        font(7, false, SUB); doc.text(doc.splitTextToSize(k.toUpperCase(), cw - 7)[0], x + 3.5, y + 5.2);
        font(11.5, true, CLS[cls ?? '']?.color ?? TEXT); doc.text(doc.splitTextToSize(v, cw - 7)[0], x + 3.5, y + 11.4);
      });
      y += ch + 7;
      continue;
    }
    // table
    const right = b.cols.map((c) => !!c.right);
    const columnStyles: Record<number, any> = {};
    b.cols.forEach((c, i) => { columnStyles[i] = { halign: c.right ? 'right' : 'left', ...(c.w ? { cellWidth: (parseFloat(c.w) / 100) * CW } : {}) }; });
    const body = b.rows.length ? b.rows.map((r) => r.map((cell) => {
      const o = typeof cell === 'string' ? { v: cell } : cell, s = o.cls ? CLS[o.cls] : undefined;
      return { content: o.v, styles: s ? { textColor: s.color, fontStyle: s.bold ? 'bold' : 'normal' } : {} };
    })) : [[{ content: b.empty ?? 'No records', colSpan: b.cols.length, styles: { halign: 'center', textColor: SUB } }]];
    autoTable(doc, {
      startY: y, margin: { left: M.l, right: M.r, top: M.t, bottom: M.b }, theme: 'plain',
      head: [b.cols.map((c, i) => ({ content: c.h, styles: { halign: right[i] ? 'right' : 'left' } }))], body: body as any,
      styles: { font: 'Noto', fontSize: 8.6, textColor: TEXT, cellPadding: { top: 2.3, bottom: 2.3, left: 3, right: 3 }, valign: 'top', overflow: 'linebreak', lineColor: LINE, lineWidth: { bottom: 0.2 } as any },
      headStyles: { fillColor: NAVY, textColor: '#FFFFFF', fontStyle: 'bold', fontSize: 8.2, lineWidth: 0 },
      bodyStyles: { fillColor: ROW_A }, alternateRowStyles: { fillColor: ROW_B },
      columnStyles, rowPageBreak: 'avoid', showHead: 'everyPage',
    });
    y = (doc as any).lastAutoTable.finalY + 8;
  }

  // Closing note with a rule above it.
  room(14); doc.setDrawColor(LINE); doc.setLineWidth(0.3); doc.line(M.l, y, W - M.r, y);
  font(8, false, SUB); doc.text(`Generated offline by ${BRAND.name} v${BRAND.version}. ${BRAND.tagline}`, M.l, y + 5);
  doc.text(`Developed by ${BRAND.createdBy} · Contact: ${BRAND.email}`, M.l, y + 9);

  // Footer on every page.
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); font(7.5, false, SUB);
    doc.text(doc.splitTextToSize(`${BRAND.name} · ${title}`, CW - 30)[0], M.l, H - 10);
    doc.text(`Page ${p} of ${pages}`, W - M.r, H - 10, { align: 'right' });
    font(6.8, false, SUB); doc.text(`${BRAND.name} — ${BRAND.tagline}  ·  Developed by ${BRAND.createdBy}  ·  ${BRAND.email}`, W / 2, H - 6, { align: 'center' });
  }
  return { blob: doc.output('blob'), pages };
}

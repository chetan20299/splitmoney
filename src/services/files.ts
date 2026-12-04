import { logExport } from '../db/transfer';
import { MAX_IMPORT_BYTES } from '../core/exchange';
import { all, encodedBytes } from '../db/store';

const nav: any = typeof navigator !== 'undefined' ? navigator : {};
export const isIOS = /iPad|iPhone|iPod/.test(nav.userAgent ?? '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
export const isAndroid = /Android/i.test(nav.userAgent ?? '');

export const safeName = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'export';
export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

export type ShareKind = 'json' | 'bluetooth' | 'csv' | 'pdf';
const MIME: Record<ShareKind, string> = { json: 'application/json', bluetooth: 'text/plain', csv: 'text/csv', pdf: 'application/pdf' };

/**
 * Hand a file to the user: the phone's share sheet when the browser can share files
 * (Bluetooth / Nearby Share / AirDrop / any app), otherwise a normal download.
 * 'bluetooth' uses .txt / text/plain: Android's Bluetooth receiver rejects unknown types such as .json.
 */
export async function shareText(baseName: string, content: string, kind: Exclude<ShareKind, 'pdf'>, meta: { scope: string; groupId: string | null }) {
  const ext = kind === 'csv' ? '.csv' : kind === 'bluetooth' ? '.splitmoney.txt' : '.splitmoney.json';
  const name = `${safeName(baseName)}-${stamp()}${ext}`;
  const file = new File([content], name, { type: MIME[kind] });
  logExport(meta.scope, meta.groupId, kind, name);
  await shareOrDownload(file, kind === 'bluetooth');
}

async function shareOrDownload(file: File, preferShare: boolean) {
  if (nav.canShare?.({ files: [file] }) && (preferShare || isIOS || isAndroid)) {
    try { await nav.share({ files: [file], title: file.name }); return; }
    catch (e: any) { if (e?.name === 'AbortError') return; } // user closed the sheet; anything else → download
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Ask the user for a file (backup to import). Resolves with its text, or null if nothing was chosen. */
export function pickBackupFile(): Promise<string | null> {
  return pickFile('.json,.txt,application/json,text/plain').then((f) => {
    if (!f) return null;
    if (f.size > MAX_IMPORT_BYTES) throw new Error('too-large');
    return f.text();
  });
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept });
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** Pick an image and shrink it (JPEG, longest side ≤ max px) so it stores compactly in the local database. */
export async function pickImage(max = 1024): Promise<string | null> {
  const f = await pickFile('image/*');
  if (!f) return null;
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) throw new Error('This image could not be read. Try a JPEG or PNG.');
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.toDataURL('image/jpeg', 0.72);
}

/** Print an HTML document through the browser (Save as PDF / share from the print sheet). */
export function printHtml(html: string) {
  return new Promise<void>((resolve) => {
    const frame = Object.assign(document.createElement('iframe'), { title: 'print' });
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    frame.onload = () => {
      const w = frame.contentWindow!;
      const cleanup = () => { setTimeout(() => frame.remove(), 1000); resolve(); };
      w.addEventListener('afterprint', cleanup, { once: true });
      w.focus();
      w.print();
      setTimeout(cleanup, 60_000); // some browsers never fire afterprint
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

/* ---------- storage management ---------- */
const imageBytes = (uri: string | null) => (uri?.startsWith('data:') ? Math.round((uri.length - uri.indexOf(',') - 1) * 0.75) : 0);

export async function storageReport() {
  const atts = all<{ uri: string }>('attachments').map((a) => a.uri);
  const photos = all<{ image_uri: string | null }>('people').map((p) => p.image_uri).filter(Boolean) as string[];
  const est = await nav.storage?.estimate?.().catch(() => null);
  const cacheBytes = (est?.usageDetails?.caches as number | undefined) ?? null;
  return {
    database: encodedBytes(),
    attachments: { bytes: [...atts, ...photos].reduce((a, u) => a + imageBytes(u), 0), files: atts.length + photos.length },
    cache: cacheBytes,
    usage: (est?.usage as number | undefined) ?? null,
    quota: (est?.quota as number | undefined) ?? null,
    persisted: (await nav.storage?.persisted?.().catch(() => false)) ?? false,
  };
}

/** Remove the offline copy of the app's files. Never touches your records (they live in IndexedDB). */
export async function clearCache() {
  if (typeof caches === 'undefined') return;
  for (const k of await caches.keys()) await caches.delete(k);
}

export const fmtBytes = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);

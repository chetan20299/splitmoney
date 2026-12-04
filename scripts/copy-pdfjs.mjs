// Copy the pdf.js viewer engine into public/pdfjs (served as static files, loaded only when a PDF preview opens).
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('public/pdfjs', { recursive: true });
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) copyFileSync(`node_modules/pdfjs-dist/legacy/build/${f}`, `public/pdfjs/${f}`);

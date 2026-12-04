// Loaded by the app as <script type="module"> when a PDF preview opens; hands pdf.js to the app.
import * as pdfjs from './pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
window.__pdfjs = pdfjs;
window.dispatchEvent(new Event('pdfjs-ready'));

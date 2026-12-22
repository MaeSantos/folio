import * as pdfjsLib from 'pdfjs-dist';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    './pdf.worker.min.mjs',
    window.location.href,
  ).href;
}

let sharedWorker: pdfjsLib.PDFWorker | null = null;
function getSharedWorker(): pdfjsLib.PDFWorker {
  if (!sharedWorker || sharedWorker.destroyed) {
    sharedWorker = new pdfjsLib.PDFWorker();
  }
  return sharedWorker;
}

export interface RenderedPage {
  pageIndex: number;
  dataUrl: string;
  width: number;
  height: number;
}

export interface RedactionBox {
  id: string;
  pageIndex: number;
  xPct: number; // 0..1
  yPct: number; // 0..1
  wPct: number; // 0..1
  hPct: number; // 0..1
}

export async function renderPdfThumbnails(
  bytes: Uint8Array,
  scale = 0.45,
): Promise<RenderedPage[]> {
  const copy = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({ data: copy, worker: getSharedWorker() });
  const pdf = await loadingTask.promise;
  const results: RenderedPage[] = [];

  try {
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      results.push({
        pageIndex: i - 1,
        dataUrl: canvas.toDataURL('image/png'),
        width: viewport.width,
        height: viewport.height,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  return results;
}

export async function renderPdfPageToDataUrl(
  bytes: Uint8Array,
  pageIndex: number,
  scale = 1.4,
): Promise<RenderedPage> {
  const copy = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({ data: copy, worker: getSharedWorker() });
  const pdf = await loadingTask.promise;
  try {
    const page = await pdf.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    return {
      pageIndex,
      dataUrl: canvas.toDataURL('image/png'),
      width: viewport.width,
      height: viewport.height,
    };
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Permanently rasterizes a PDF page at high DPI and burns solid black redaction boxes
 * directly into the pixel data so underlying PDF text cannot be selected or recovered.
 */
export async function rasterizePageWithRedactions(
  bytes: Uint8Array,
  pageIndex: number,
  boxes: RedactionBox[],
  scale = 2.0,
): Promise<Uint8Array> {
  const copy = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({ data: copy, worker: getSharedWorker() });
  const pdf = await loadingTask.promise;
  try {
    const page = await pdf.getPage(pageIndex + 1);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    ctx.fillStyle = '#09090B';
    for (const box of boxes) {
      if (box.pageIndex !== pageIndex) continue;
      ctx.fillRect(
        box.xPct * canvas.width,
        box.yPct * canvas.height,
        box.wPct * canvas.width,
        box.hPct * canvas.height,
      );
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode redacted page'))),
        'image/png',
      );
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    await loadingTask.destroy();
  }
}

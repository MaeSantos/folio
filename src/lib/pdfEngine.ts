import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export interface PagePlanItem {
  sourceIndex: number;
  pageIndex: number;
  rotationDelta: number; // 0, 90, 180, 270
}

export interface PdfMetadataInfo {
  pageCount: number;
  title: string;
  author: string;
  subject: string;
  creator: string;
  producer: string;
  keywords: string;
  creationDate: string;
  modificationDate: string;
}

export interface WatermarkOptions {
  text: string;
  fontSize: number;
  opacity: number;
  angleDeg: number;
  tiled: boolean;
  colorHex: string;
  addPageNumbers: boolean;
}

export interface SignaturePlacement {
  pageIndex: number;
  xPct: number; // 0..1 from left
  yPct: number; // 0..1 from top
  widthPct: number; // 0.08..0.60 of page width
}

export interface ImagePdfItem {
  name: string;
  bytes: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
}

export interface ImagesToPdfOptions {
  pageSize: 'fit' | 'a4' | 'letter';
  marginPt: number;
}

function hexToRgbUnit(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return { r: 0.45, g: 0.16, b: 0.09 };
  const n = Number.parseInt(clean, 16);
  if (Number.isNaN(n)) return { r: 0.45, g: 0.16, b: 0.09 };
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
}

/**
 * Parse human page ranges like "1-3, 5, 7-8" into deduplicated 0-based page indices.
 */
export function parsePageRanges(input: string, totalPages: number): number[] {
  if (totalPages <= 0) return [];
  const trimmed = input.trim();
  if (!trimmed) return [];

  const result: number[] = [];
  const seen = new Set<number>();

  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;

    if (token.includes('-')) {
      const [rawStart, rawEnd] = token.split('-').map((s) => s.trim());
      const start = Number.parseInt(rawStart, 10);
      const end = Number.parseInt(rawEnd, 10);
      if (Number.isNaN(start) || Number.isNaN(end)) {
        throw new Error(`Invalid range "${token}". Use formats like 1-3, 5.`);
      }
      const lo = Math.max(1, Math.min(start, end));
      const hi = Math.min(totalPages, Math.max(start, end));
      for (let p = lo; p <= hi; p += 1) {
        const idx = p - 1;
        if (!seen.has(idx)) {
          seen.add(idx);
          result.push(idx);
        }
      }
    } else {
      const pageNum = Number.parseInt(token, 10);
      if (Number.isNaN(pageNum) || pageNum < 1 || pageNum > totalPages) {
        throw new Error(`Page "${token}" is out of range (1-${totalPages}).`);
      }
      const idx = pageNum - 1;
      if (!seen.has(idx)) {
        seen.add(idx);
        result.push(idx);
      }
    }
  }

  return result;
}

export async function inspectPdfMetadata(bytes: Uint8Array): Promise<PdfMetadataInfo> {
  const doc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  return {
    pageCount: doc.getPageCount(),
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    creator: doc.getCreator() ?? '',
    producer: doc.getProducer() ?? '',
    keywords: doc.getKeywords() ?? '',
    creationDate: doc.getCreationDate()?.toISOString() ?? '',
    modificationDate: doc.getModificationDate()?.toISOString() ?? '',
  };
}

export async function mergeAndOrganizePdfs(
  sources: Uint8Array[],
  plan: PagePlanItem[],
): Promise<Uint8Array> {
  if (plan.length === 0) {
    throw new Error('Select at least one page to export.');
  }

  const loadedSources = await Promise.all(
    sources.map((buf) => PDFDocument.load(buf, { ignoreEncryption: true })),
  );
  const outDoc = await PDFDocument.create();

  for (const item of plan) {
    const srcDoc = loadedSources[item.sourceIndex];
    if (!srcDoc) throw new Error(`Missing source PDF at index ${item.sourceIndex}`);
    const [copied] = await outDoc.copyPages(srcDoc, [item.pageIndex]);
    const currentRot = copied.getRotation().angle;
    const nextRot = (currentRot + item.rotationDelta) % 360;
    copied.setRotation(degrees(nextRot));
    outDoc.addPage(copied);
  }

  return outDoc.save();
}

export async function splitPdfToSelected(
  bytes: Uint8Array,
  zeroBasedIndices: number[],
): Promise<Uint8Array> {
  if (zeroBasedIndices.length === 0) {
    throw new Error('No pages selected to extract.');
  }
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, zeroBasedIndices);
  for (const page of copied) {
    outDoc.addPage(page);
  }
  return outDoc.save();
}

export async function splitPdfToSinglePages(
  bytes: Uint8Array,
): Promise<Array<{ pageNumber: number; bytes: Uint8Array }>> {
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const count = srcDoc.getPageCount();
  const outputs: Array<{ pageNumber: number; bytes: Uint8Array }> = [];

  for (let i = 0; i < count; i += 1) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(srcDoc, [i]);
    single.addPage(copied);
    outputs.push({
      pageNumber: i + 1,
      bytes: await single.save(),
    });
  }

  return outputs;
}

export async function applyWatermarkAndNumbers(
  bytes: Uint8Array,
  options: WatermarkOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await doc.embedFont(StandardFonts.Helvetica);
  const { r, g, b } = hexToRgbUnit(options.colorHex);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const trimmedText = options.text.trim();

    if (trimmedText) {
      const textWidth = font.widthOfTextAtSize(trimmedText, options.fontSize);
      if (options.tiled) {
        const stepX = Math.max(textWidth + 90, 210);
        const stepY = Math.max(options.fontSize * 3.4, 150);
        for (let y = 60; y < height + 60; y += stepY) {
          for (let x = 20; x < width + 60; x += stepX) {
            page.drawText(trimmedText, {
              x,
              y,
              size: options.fontSize,
              font,
              color: rgb(r, g, b),
              opacity: options.opacity,
              rotate: degrees(options.angleDeg),
            });
          }
        }
      } else {
        page.drawText(trimmedText, {
          x: Math.max(24, (width - textWidth * 0.75) / 2),
          y: height / 2 - options.fontSize / 2,
          size: options.fontSize,
          font,
          color: rgb(r, g, b),
          opacity: options.opacity,
          rotate: degrees(options.angleDeg),
        });
      }
    }

    if (options.addPageNumbers) {
      const footer = `Page ${idx + 1} of ${total}`;
      const fSize = 10;
      const fWidth = regularFont.widthOfTextAtSize(footer, fSize);
      page.drawText(footer, {
        x: (width - fWidth) / 2,
        y: 22,
        size: fSize,
        font: regularFont,
        color: rgb(0.35, 0.35, 0.35),
        opacity: 0.85,
      });
    }
  });

  return doc.save();
}

export async function stampSignatureOnPdf(
  bytes: Uint8Array,
  signaturePngBytes: Uint8Array,
  placement: SignaturePlacement,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const target = pages[placement.pageIndex];
  if (!target) {
    throw new Error(`Invalid target page index ${placement.pageIndex}.`);
  }

  const sigImage = await doc.embedPng(signaturePngBytes);
  const { width: pageW, height: pageH } = target.getSize();
  const drawW = pageW * Math.min(0.75, Math.max(0.08, placement.widthPct));
  const aspect = sigImage.height / Math.max(sigImage.width, 1);
  const drawH = drawW * aspect;

  // Convert normalized top-left coordinates to PDF bottom-left coordinates
  const drawX = Math.max(0, Math.min(pageW - drawW, placement.xPct * pageW));
  const drawY = Math.max(0, Math.min(pageH - drawH, pageH - placement.yPct * pageH - drawH));

  target.drawImage(sigImage, {
    x: drawX,
    y: drawY,
    width: drawW,
    height: drawH,
  });

  return doc.save();
}

export async function scrubPdfMetadata(bytes: Uint8Array): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  const cleanDoc = await PDFDocument.create({ updateMetadata: false });
  const indices = srcDoc.getPageIndices();
  const copied = await cleanDoc.copyPages(srcDoc, indices);
  for (const page of copied) {
    cleanDoc.addPage(page);
  }

  cleanDoc.setTitle('');
  cleanDoc.setAuthor('');
  cleanDoc.setSubject('');
  cleanDoc.setCreator('');
  cleanDoc.setProducer('');
  cleanDoc.setKeywords([]);
  const epoch = new Date(0);
  cleanDoc.setCreationDate(epoch);
  cleanDoc.setModificationDate(epoch);

  return cleanDoc.save();
}

export async function replacePagesWithRasterizedPngs(
  bytes: Uint8Array,
  replacements: Map<number, Uint8Array>,
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const total = srcDoc.getPageCount();

  for (let i = 0; i < total; i += 1) {
    const pngBytes = replacements.get(i);
    if (pngBytes) {
      const origSize = srcDoc.getPage(i).getSize();
      const embedded = await outDoc.embedPng(pngBytes);
      const page = outDoc.addPage([origSize.width, origSize.height]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: origSize.width,
        height: origSize.height,
      });
    } else {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
    }
  }

  return outDoc.save();
}

export async function imagesToPdf(
  images: ImagePdfItem[],
  options: ImagesToPdfOptions,
): Promise<Uint8Array> {
  if (images.length === 0) {
    throw new Error('Add at least one image to build a PDF.');
  }
  const doc = await PDFDocument.create();
  const sizes: Record<'a4' | 'letter', [number, number]> = {
    a4: [595.28, 841.89],
    letter: [612, 792],
  };

  for (const item of images) {
    const embedded =
      item.mimeType === 'image/png'
        ? await doc.embedPng(item.bytes)
        : await doc.embedJpg(item.bytes);

    if (options.pageSize === 'fit') {
      const m = options.marginPt;
      const page = doc.addPage([embedded.width + m * 2, embedded.height + m * 2]);
      page.drawImage(embedded, {
        x: m,
        y: m,
        width: embedded.width,
        height: embedded.height,
      });
    } else {
      const [pw, ph] = sizes[options.pageSize];
      const page = doc.addPage([pw, ph]);
      const availW = Math.max(40, pw - options.marginPt * 2);
      const availH = Math.max(40, ph - options.marginPt * 2);
      const scale = Math.min(availW / embedded.width, availH / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      page.drawImage(embedded, {
        x: (pw - drawW) / 2,
        y: (ph - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return doc.save();
}

export async function generateSamplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  doc.setTitle('Project Atlas — Internal Release Brief');
  doc.setAuthor('Jordan Reyes (Internal)');
  doc.setSubject('Confidential Q4 Hardware Specification');
  doc.setCreator('Internal Export Tool v2.4');
  doc.setProducer('Acme Office Suite');
  doc.setKeywords(['confidential', 'internal', 'draft', 'budget']);

  const pagesContent = [
    {
      kicker: 'INTERNAL MEMORANDUM · PAGE 01',
      title: 'Project Atlas — Release Specification',
      body: [
        'Prepared for: Operations & Engineering Review',
        'Document Reference: ATL-2026-0419 (Contains hidden PDF metadata)',
        '',
        'Summary: This sample multi-page PDF is generated completely in your',
        'browser so you can test merging, reordering, splitting, watermarking,',
        'handwritten signing, permanent burn-in redaction, and metadata scrubbing.',
        '',
        'Sensitive Account ID: ACCT-9942-8810-XX (Try redacting this line!)',
        'Internal Cost Target: $148,500 USD per regional node.',
      ],
    },
    {
      kicker: 'ARCHITECTURE NOTES · PAGE 02',
      title: 'Zero-Upload Local Processing',
      body: [
        'Traditional online PDF utilities require uploading sensitive contracts,',
        'invoices, and identification scans to remote cloud servers.',
        '',
        'Folio executes every byte operation locally inside browser memory using',
        'WebAssembly and Canvas rendering. Disconnect your Wi-Fi and every tool',
        'continues working identically with zero network requests.',
      ],
    },
    {
      kicker: 'VERIFICATION CHECKLIST · PAGE 03',
      title: 'Document Integrity & Redaction',
      body: [
        '1. Reorder or rotate pages visually without re-uploading files.',
        '2. Burn-in redaction rasterizes redacted pages so underlying text',
        '   cannot be copied or recovered from PDF content streams.',
        '3. Scrub Title, Author, Producer, and timestamps before sharing.',
        '',
        'Contact Email (Sample PII): jordan.reyes@example.internal',
      ],
    },
    {
      kicker: 'SIGN-OFF · PAGE 04',
      title: 'Approval & Authorized Signature',
      body: [
        'I confirm that the attached specifications have been reviewed for',
        'distribution and all confidential metadata has been verified.',
        '',
        'Authorized Signatory:',
        '',
        '________________________________________________',
        'Use the Sign tool to place your drawn signature on the line above.',
      ],
    },
  ];

  for (const section of pagesContent) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawRectangle({ x: 0, y: 825, width: 595.28, height: 16.89, color: rgb(0.75, 0.27, 0.12) });
    page.drawText(section.kicker, {
      x: 56,
      y: 770,
      size: 9.5,
      font: bold,
      color: rgb(0.52, 0.5, 0.47),
    });
    page.drawText(section.title, {
      x: 56,
      y: 734,
      size: 22,
      font: bold,
      color: rgb(0.09, 0.09, 0.09),
    });
    page.drawLine({
      start: { x: 56, y: 716 },
      end: { x: 539, y: 716 },
      thickness: 1,
      color: rgb(0.86, 0.84, 0.81),
    });

    let y = 682;
    for (const line of section.body) {
      page.drawText(line, {
        x: 56,
        y,
        size: 12,
        font: regular,
        color: rgb(0.2, 0.2, 0.2),
      });
      y -= 24;
    }
  }

  return doc.save();
}

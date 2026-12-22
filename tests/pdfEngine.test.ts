import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  applyWatermarkAndNumbers,
  generateSamplePdf,
  imagesToPdf,
  inspectPdfMetadata,
  mergeAndOrganizePdfs,
  parsePageRanges,
  replacePagesWithRasterizedPngs,
  scrubPdfMetadata,
  splitPdfToSelected,
  splitPdfToSinglePages,
  stampSignatureOnPdf,
} from '../src/lib/pdfEngine';

// Minimal valid 1x1 red PNG binary (67 bytes) for signature / rasterization / image-to-PDF tests
const ONE_PIXEL_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('parsePageRanges', () => {
  it('parses single pages, ranges, reversed ranges, and deduplicates', () => {
    expect(parsePageRanges('1-3, 5, 2', 6)).toEqual([0, 1, 2, 4]);
    expect(parsePageRanges('4-2', 5)).toEqual([1, 2, 3]);
    expect(parsePageRanges('', 4)).toEqual([]);
  });

  it('rejects out-of-range or malformed tokens', () => {
    expect(() => parsePageRanges('0', 4)).toThrow(/out of range/i);
    expect(() => parsePageRanges('9', 4)).toThrow(/out of range/i);
    expect(() => parsePageRanges('a-b', 4)).toThrow(/invalid range/i);
  });
});

describe('PDF engine core operations', () => {
  it('generates a 4-page sample PDF with populated metadata', async () => {
    const sample = await generateSamplePdf();
    const meta = await inspectPdfMetadata(sample);

    expect(meta.pageCount).toBe(4);
    expect(meta.title).toContain('Project Atlas');
    expect(meta.author).toContain('Jordan Reyes');
    expect(meta.producer).toBe('Acme Office Suite');
  });

  it('merges multiple PDFs, reorders pages, and applies 90-degree rotations', async () => {
    const docA = await generateSamplePdf();
    const docB = await generateSamplePdf();

    const merged = await mergeAndOrganizePdfs([docA, docB], [
      { sourceIndex: 0, pageIndex: 3, rotationDelta: 90 },
      { sourceIndex: 1, pageIndex: 0, rotationDelta: 180 },
      { sourceIndex: 0, pageIndex: 1, rotationDelta: 0 },
    ]);

    const loaded = await PDFDocument.load(merged);
    expect(loaded.getPageCount()).toBe(3);
    expect(loaded.getPage(0).getRotation().angle).toBe(90);
    expect(loaded.getPage(1).getRotation().angle).toBe(180);
    expect(loaded.getPage(2).getRotation().angle).toBe(0);
  });

  it('splits selected pages and bursts into single-page PDFs', async () => {
    const sample = await generateSamplePdf();

    const subset = await splitPdfToSelected(sample, [0, 2]);
    expect((await PDFDocument.load(subset)).getPageCount()).toBe(2);

    const singles = await splitPdfToSinglePages(sample);
    expect(singles).toHaveLength(4);
    for (const entry of singles) {
      const parsed = await PDFDocument.load(entry.bytes);
      expect(parsed.getPageCount()).toBe(1);
    }
  });

  it('applies tiled and centered watermarks plus page numbers without corrupting pages', async () => {
    const sample = await generateSamplePdf();

    const watermarked = await applyWatermarkAndNumbers(sample, {
      text: 'DRAFT',
      fontSize: 42,
      opacity: 0.25,
      angleDeg: -35,
      tiled: true,
      colorHex: '#9A3412',
      addPageNumbers: true,
    });

    const loaded = await PDFDocument.load(watermarked);
    expect(loaded.getPageCount()).toBe(4);
    expect(watermarked.byteLength).toBeGreaterThan(sample.byteLength);
  });

  it('stamps a PNG signature onto a target page', async () => {
    const sample = await generateSamplePdf();
    const signed = await stampSignatureOnPdf(sample, ONE_PIXEL_PNG, {
      pageIndex: 3,
      xPct: 0.12,
      yPct: 0.65,
      widthPct: 0.25,
    });

    const loaded = await PDFDocument.load(signed);
    expect(loaded.getPageCount()).toBe(4);
  });

  it('scrubs all hidden PDF metadata fields completely', async () => {
    const sample = await generateSamplePdf();
    const before = await inspectPdfMetadata(sample);
    expect(before.title.length).toBeGreaterThan(0);
    expect(before.author.length).toBeGreaterThan(0);

    const scrubbed = await scrubPdfMetadata(sample);
    const after = await inspectPdfMetadata(scrubbed);

    expect(after.pageCount).toBe(before.pageCount);
    expect(after.title).toBe('');
    expect(after.author).toBe('');
    expect(after.subject).toBe('');
    expect(after.creator).toBe('');
    expect(after.producer).toBe('');
    expect(after.keywords).toBe('');
  });

  it('replaces redacted pages with rasterized PNG images while preserving untouched pages', async () => {
    const sample = await generateSamplePdf();
    const replacements = new Map<number, Uint8Array>([[0, ONE_PIXEL_PNG]]);
    const redacted = await replacePagesWithRasterizedPngs(sample, replacements);

    const loaded = await PDFDocument.load(redacted);
    expect(loaded.getPageCount()).toBe(4);
    const p0Size = loaded.getPage(0).getSize();
    expect(Math.round(p0Size.width)).toBe(595);
    expect(Math.round(p0Size.height)).toBe(842);
  });

  it('compiles PNG images into A4 and Fit-to-Image multi-page PDFs', async () => {
    const a4Pdf = await imagesToPdf(
      [
        { name: 'img1.png', bytes: ONE_PIXEL_PNG, mimeType: 'image/png' },
        { name: 'img2.png', bytes: ONE_PIXEL_PNG, mimeType: 'image/png' },
      ],
      { pageSize: 'a4', marginPt: 24 },
    );
    const loadedA4 = await PDFDocument.load(a4Pdf);
    expect(loadedA4.getPageCount()).toBe(2);
    expect(Math.round(loadedA4.getPage(0).getSize().width)).toBe(595);

    const fitPdf = await imagesToPdf(
      [{ name: 'img1.png', bytes: ONE_PIXEL_PNG, mimeType: 'image/png' }],
      { pageSize: 'fit', marginPt: 10 },
    );
    const loadedFit = await PDFDocument.load(fitPdf);
    expect(loadedFit.getPage(0).getSize()).toEqual({ width: 21, height: 21 });
  });
});

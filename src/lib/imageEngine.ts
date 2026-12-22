export interface ImageProcessOptions {
  format: 'image/webp' | 'image/jpeg' | 'image/png';
  quality: number; // 0.1..1.0
  maxDimension: number; // 0 = keep original
}

export interface ProcessedImageResult {
  name: string;
  originalSize: number;
  processedSize: number;
  originalWidth: number;
  originalHeight: number;
  newWidth: number;
  newHeight: number;
  savingsPct: number;
  blob: Blob;
  previewUrl: string;
  exifStripped: boolean;
}

function extensionForMime(mime: ImageProcessOptions['format']): string {
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/jpeg') return 'jpg';
  return 'png';
}

function loadImageElement(srcUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image file.'));
    img.src = srcUrl;
  });
}

/**
 * Re-encodes any image via an offscreen HTML5 Canvas, permanently stripping EXIF,
 * GPS coordinates, camera serial numbers, and thumbnails while resizing/compressing.
 */
export async function processImageForPrivacy(
  file: File,
  options: ImageProcessOptions,
): Promise<ProcessedImageResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const origW = img.naturalWidth;
    const origH = img.naturalHeight;

    let newW = origW;
    let newH = origH;
    if (options.maxDimension > 0 && Math.max(origW, origH) > options.maxDimension) {
      const scale = options.maxDimension / Math.max(origW, origH);
      newW = Math.max(1, Math.round(origW * scale));
      newH = Math.max(1, Math.round(origH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = newW;
    canvas.height = newH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    if (options.format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, newW, newH);
    }
    ctx.drawImage(img, 0, 0, newW, newH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image encoding failed.'))),
        options.format,
        options.format === 'image/png' ? undefined : options.quality,
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const outName = `${baseName}_clean.${extensionForMime(options.format)}`;
    const savingsPct =
      file.size > 0 ? Math.round((1 - blob.size / file.size) * 1000) / 10 : 0;

    return {
      name: outName,
      originalSize: file.size,
      processedSize: blob.size,
      originalWidth: origW,
      originalHeight: origH,
      newWidth: newW,
      newHeight: newH,
      savingsPct,
      blob,
      previewUrl: URL.createObjectURL(blob),
      exifStripped: true,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function fileToNormalizedImageForPdf(
  file: File,
): Promise<{ name: string; bytes: Uint8Array; mimeType: 'image/png' | 'image/jpeg' }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0);

    const isPng = file.type === 'image/png';
    const targetMime: 'image/png' | 'image/jpeg' = isPng ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to normalize image.'))),
        targetMime,
        targetMime === 'image/jpeg' ? 0.92 : undefined,
      );
    });
    return {
      name: file.name,
      bytes: new Uint8Array(await blob.arrayBuffer()),
      mimeType: targetMime,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function generateSampleImageFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const grad = ctx.createLinearGradient(0, 0, 1600, 1000);
  grad.addColorStop(0, '#E8DFD1');
  grad.addColorStop(0.55, '#C8B8A2');
  grad.addColorStop(1, '#8C6E58');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1600, 1000);

  // Architectural geometric composition for clear compression/resize testing
  ctx.fillStyle = '#1E1D1B';
  ctx.fillRect(140, 160, 560, 680);
  ctx.fillStyle = '#C2410C';
  ctx.beginPath();
  ctx.arc(1080, 480, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F7F6F3';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('FOLIO SAMPLE', 210, 320);
  ctx.font = '28px monospace';
  ctx.fillText('1600 x 1000 · LOCAL PRIVACY TEST', 210, 390);
  ctx.fillText('EXIF / GPS SCRUB + COMPRESSION', 210, 440);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Sample generation failed'))), 'image/png');
  });
  return new File([blob], 'sample_studio_photo.png', { type: 'image/png' });
}

import JSZip from 'jszip';

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const safeCopy = new Uint8Array(bytes);
  downloadBlob(new Blob([safeCopy], { type: 'application/pdf' }), filename);
}

export async function downloadZipFiles(
  entries: Array<{ name: string; data: Uint8Array | Blob }>,
  zipFilename: string,
): Promise<void> {
  const zip = new JSZip();
  for (const entry of entries) {
    zip.file(entry.name, entry.data);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, zipFilename);
}

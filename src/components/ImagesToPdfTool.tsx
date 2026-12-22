import { ArrowLeft, ArrowRight, Download, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { downloadPdfBytes, formatBytes } from '../lib/download';
import { fileToNormalizedImageForPdf, generateSampleImageFile } from '../lib/imageEngine';
import { imagesToPdf } from '../lib/pdfEngine';
import type { ImagesToPdfOptions } from '../lib/pdfEngine';
import { DropZone } from './DropZone';
import { StatusBanner } from './StatusBanner';
import type { StatusMessage } from './StatusBanner';

interface QueuedImage {
  id: string;
  file: File;
  previewUrl: string;
}

export function ImagesToPdfTool() {
  const [items, setItems] = useState<QueuedImage[]>([]);
  const [pageSize, setPageSize] = useState<ImagesToPdfOptions['pageSize']>('a4');
  const [marginPt, setMarginPt] = useState(24);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusMessage | null>(null);

  useEffect(() => {
    return () => {
      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
  }, [items]);

  const addFiles = (files: File[]) => {
    const valid = files.filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) {
      setStatus({ kind: 'error', text: 'Select PNG, JPEG, or WebP images.' });
      return;
    }
    const next = valid.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setItems((prev) => [...prev, ...next]);
    setStatus(null);
  };

  const handleLoadSample = async () => {
    setBusy(true);
    try {
      const sample = await generateSampleImageFile();
      addFiles([sample]);
    } finally {
      setBusy(false);
    }
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeItem = (idx: number) => {
    setItems((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleBuildPdf = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setStatus(null);
    try {
      const normalized = await Promise.all(
        items.map((it) => fileToNormalizedImageForPdf(it.file)),
      );
      const out = await imagesToPdf(normalized, { pageSize, marginPt });
      const outName =
        items.length === 1
          ? `${items[0].file.name.replace(/\.[^.]+$/, '')}.pdf`
          : 'folio_images.pdf';
      downloadPdfBytes(out, outName);
      setStatus({
        kind: 'success',
        text: `Saved ${outName} (${items.length} ${items.length === 1 ? 'image' : 'images'}, ${formatBytes(out.byteLength)}).`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'PDF compilation failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <header className="tool-header">
        <div>
          <h1 className="tool-title">Images to PDF</h1>
          <p className="tool-desc">
            Pack scanned receipts, photos, or PNG screenshots into a single clean multi-page PDF without uploading them.
          </p>
        </div>

        {items.length > 0 && (
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
                setItems([]);
                setStatus(null);
              }}
            >
              Clear all
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={handleBuildPdf}>
              <Download size={15} />
              Compile PDF ({items.length})
            </button>
          </div>
        )}
      </header>

      <StatusBanner status={status} onDismiss={() => setStatus(null)} />

      {items.length === 0 ? (
        <DropZone
          accept="image/png,image/jpeg,image/webp"
          multiple
          title="Drop PNG, JPEG, or WebP images here"
          hint="Re-encoded cleanly via Canvas so camera EXIF tags are stripped automatically."
          buttonLabel="Select Images"
          sampleLabel="Load Sample Photo"
          busy={busy}
          onFiles={addFiles}
          onLoadSample={handleLoadSample}
        />
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar-group">
              <label className="field-label" htmlFor="pdf-page-size" style={{ flexDirection: 'row', gap: 8 }}>
                Page size
                <select
                  id="pdf-page-size"
                  className="select"
                  style={{ width: 'auto' }}
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as ImagesToPdfOptions['pageSize'])}
                >
                  <option value="a4">A4 (Portrait)</option>
                  <option value="letter">US Letter</option>
                  <option value="fit">Fit to Image</option>
                </select>
              </label>

              <label className="field-label" htmlFor="pdf-margin" style={{ flexDirection: 'row', gap: 8 }}>
                Margin
                <select
                  id="pdf-margin"
                  className="select"
                  style={{ width: 'auto' }}
                  value={marginPt}
                  onChange={(e) => setMarginPt(Number(e.target.value))}
                >
                  <option value={0}>None (0pt)</option>
                  <option value={24}>Standard (24pt)</option>
                  <option value={48}>Wide (48pt)</option>
                </select>
              </label>
            </div>

            <DropZone
              accept="image/png,image/jpeg,image/webp"
              multiple
              compact
              title="Add more images"
              hint="PNG, JPG, WebP"
              buttonLabel="Add images"
              busy={busy}
              onFiles={addFiles}
            />
          </div>

          <div className="page-grid">
            {items.map((item, idx) => (
              <div key={item.id} className="page-card">
                <div className="page-thumb-frame">
                  <span className="page-badge">{idx + 1}</span>
                  <img src={item.previewUrl} alt={item.file.name} />
                </div>
                <div className="page-card-footer">
                  <span className="page-source-label" title={item.file.name}>
                    {item.file.name}
                  </span>
                  <span
                    className="mono"
                    style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}
                  >
                    {formatBytes(item.file.size)}
                  </span>
                </div>
                <div className="page-actions" style={{ justifyContent: 'space-between' }}>
                  <div className="page-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Move left"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                    >
                      <ArrowLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Move right"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                    >
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="Remove image"
                    onClick={() => removeItem(idx)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

import { Archive, Download, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { downloadBlob, downloadZipFiles, formatBytes } from '../lib/download';
import { generateSampleImageFile, processImageForPrivacy } from '../lib/imageEngine';
import type { ImageProcessOptions, ProcessedImageResult } from '../lib/imageEngine';
import { DropZone } from './DropZone';
import { StatusBanner } from './StatusBanner';
import type { StatusMessage } from './StatusBanner';

export function ImagePrivacyTool() {
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [results, setResults] = useState<ProcessedImageResult[]>([]);
  const [format, setFormat] = useState<ImageProcessOptions['format']>('image/webp');
  const [quality, setQuality] = useState(0.84);
  const [maxDimension, setMaxDimension] = useState(1920);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusMessage | null>(null);

  useEffect(() => {
    if (sourceFiles.length === 0) {
      return;
    }

    let cancelled = false;
    const createdUrls: string[] = [];

    Promise.resolve()
      .then(() => {
        if (!cancelled) {
          setBusy(true);
          setStatus(null);
        }
        return Promise.all(
          sourceFiles.map((file) =>
            processImageForPrivacy(file, { format, quality, maxDimension }),
          ),
        );
      })
      .then((processed) => {
        if (cancelled) {
          processed.forEach((p) => URL.revokeObjectURL(p.previewUrl));
          return;
        }
        processed.forEach((p) => createdUrls.push(p.previewUrl));
        setResults(processed);
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus({
            kind: 'error',
            text: err instanceof Error ? err.message : 'Image processing failed.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [sourceFiles, format, quality, maxDimension]);

  const handleFiles = (files: File[]) => {
    const valid = files.filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) {
      setStatus({ kind: 'error', text: 'Select PNG, JPEG, or WebP images.' });
      return;
    }
    setSourceFiles((prev) => [...prev, ...valid]);
  };

  const handleLoadSample = async () => {
    setBusy(true);
    try {
      const sample = await generateSampleImageFile();
      setSourceFiles((prev) => [...prev, sample]);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAllZip = async () => {
    if (results.length === 0) return;
    await downloadZipFiles(
      results.map((r) => ({ name: r.name, data: r.blob })),
      'folio_clean_images.zip',
    );
    setStatus({
      kind: 'success',
      text: `Bundled ${results.length} EXIF-stripped ${results.length === 1 ? 'image' : 'images'} into folio_clean_images.zip.`,
    });
  };

  const totalOrig = results.reduce((acc, r) => acc + r.originalSize, 0);
  const totalOut = results.reduce((acc, r) => acc + r.processedSize, 0);
  const totalSavedPct = totalOrig > 0 ? Math.round((1 - totalOut / totalOrig) * 1000) / 10 : 0;

  return (
    <div>
      <header className="tool-header">
        <div>
          <h1 className="tool-title">Image Privacy &amp; Compression</h1>
          <p className="tool-desc">
            Re-encode photos locally through Canvas to permanently strip EXIF/GPS camera metadata, resize, and convert to WebP, JPEG, or PNG.
          </p>
        </div>

        {results.length > 0 && (
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setSourceFiles([]);
                setResults([]);
                setStatus(null);
              }}
            >
              Clear all
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={handleDownloadAllZip}
            >
              <Archive size={15} />
              Download ZIP ({results.length})
            </button>
          </div>
        )}
      </header>

      <StatusBanner status={status} onDismiss={() => setStatus(null)} />

      {sourceFiles.length === 0 ? (
        <DropZone
          accept="image/png,image/jpeg,image/webp"
          multiple
          title="Drop photos to strip EXIF metadata & compress"
          hint="GPS coordinates, lens serials, and camera timestamps are stripped in memory."
          buttonLabel="Select Photos"
          sampleLabel="Load Sample Photo"
          busy={busy}
          onFiles={handleFiles}
          onLoadSample={handleLoadSample}
        />
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar-group">
              <label className="field-label" htmlFor="img-format" style={{ flexDirection: 'row', gap: 8 }}>
                Format
                <select
                  id="img-format"
                  className="select"
                  style={{ width: 'auto' }}
                  value={format}
                  onChange={(e) => setFormat(e.target.value as ImageProcessOptions['format'])}
                >
                  <option value="image/webp">WebP</option>
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/png">PNG (Lossless)</option>
                </select>
              </label>

              {format !== 'image/png' && (
                <label className="field-label" htmlFor="img-quality" style={{ flexDirection: 'row', gap: 8 }}>
                  Quality
                  <input
                    id="img-quality"
                    type="range"
                    className="range-input"
                    style={{ width: 100 }}
                    min={0.4}
                    max={0.96}
                    step={0.02}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                  />
                  <span className="mono">{Math.round(quality * 100)}%</span>
                </label>
              )}

              <label className="field-label" htmlFor="img-max" style={{ flexDirection: 'row', gap: 8 }}>
                Max edge
                <select
                  id="img-max"
                  className="select"
                  style={{ width: 'auto' }}
                  value={maxDimension}
                  onChange={(e) => setMaxDimension(Number(e.target.value))}
                >
                  <option value={0}>Keep original</option>
                  <option value={2560}>2560 px</option>
                  <option value={1920}>1920 px</option>
                  <option value={1280}>1280 px</option>
                  <option value={800}>800 px</option>
                </select>
              </label>
            </div>

            <div className="toolbar-group">
              <span className="meta-pill success">
                {formatBytes(totalOrig)} → {formatBytes(totalOut)} ({totalSavedPct >= 0 ? `-${totalSavedPct}%` : `+${Math.abs(totalSavedPct)}%`})
              </span>
            </div>
          </div>

          <div className="image-list">
            {results.map((item) => (
              <div key={item.name + item.processedSize} className="image-row">
                <img src={item.previewUrl} alt={item.name} className="image-row-thumb" />

                <div style={{ minWidth: 0 }}>
                  <p className="image-row-title">{item.name}</p>
                  <div className="image-row-stats">
                    <span>
                      {item.originalWidth}×{item.originalHeight} → {item.newWidth}×{item.newHeight}
                    </span>
                    <span>
                      {formatBytes(item.originalSize)} → {formatBytes(item.processedSize)}
                    </span>
                    <span className="meta-pill success">
                      <ShieldCheck size={12} />
                      EXIF stripped
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => downloadBlob(item.blob, item.name)}
                >
                  <Download size={14} />
                  Save
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

import { Archive, Check, Download } from 'lucide-react';
import { useState } from 'react';
import { downloadPdfBytes, downloadZipFiles, formatBytes } from '../lib/download';
import {
  generateSamplePdf,
  parsePageRanges,
  splitPdfToSelected,
  splitPdfToSinglePages,
} from '../lib/pdfEngine';
import { renderPdfThumbnails } from '../lib/pdfRenderer';
import type { RenderedPage } from '../lib/pdfRenderer';
import { DropZone } from './DropZone';
import { StatusBanner } from './StatusBanner';
import type { StatusMessage } from './StatusBanner';

export function SplitTool() {
  const [fileName, setFileName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [thumbs, setThumbs] = useState<RenderedPage[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [rangeText, setRangeText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusMessage | null>(null);

  const loadPdf = async (name: string, bytes: Uint8Array) => {
    setBusy(true);
    setStatus(null);
    try {
      const rendered = await renderPdfThumbnails(bytes, 0.42);
      setFileName(name);
      setPdfBytes(bytes);
      setThumbs(rendered);
      const initial = new Set(rendered.map((r) => r.pageIndex));
      setSelected(initial);
      setRangeText(rendered.length > 1 ? `1-${Math.min(2, rendered.length)}` : '1');
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to parse PDF.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    await loadPdf(file.name, new Uint8Array(await file.arrayBuffer()));
  };

  const handleLoadSample = async () => {
    const bytes = await generateSamplePdf();
    await loadPdf('project_atlas_brief.pdf', bytes);
  };

  const togglePage = (pageIndex: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(pageIndex)) next.delete(pageIndex);
      else next.add(pageIndex);
      return next;
    });
  };

  const applyRange = () => {
    if (thumbs.length === 0) return;
    try {
      const indices = parsePageRanges(rangeText, thumbs.length);
      if (indices.length === 0) {
        setStatus({ kind: 'error', text: 'Enter page numbers or ranges such as 1-2, 4.' });
        return;
      }
      setSelected(new Set(indices));
      setStatus({
        kind: 'info',
        text: `Selected ${indices.length} ${indices.length === 1 ? 'page' : 'pages'} from range "${rangeText}".`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Invalid page range.' });
    }
  };

  const handleExtractSelected = async () => {
    if (!pdfBytes || selected.size === 0) return;
    setBusy(true);
    setStatus(null);
    try {
      const ordered = Array.from(selected).sort((a, b) => a - b);
      const out = await splitPdfToSelected(pdfBytes, ordered);
      const outName = fileName.replace(/\.pdf$/i, '_extracted.pdf');
      downloadPdfBytes(out, outName);
      setStatus({
        kind: 'success',
        text: `Extracted ${ordered.length} ${ordered.length === 1 ? 'page' : 'pages'} to ${outName} (${formatBytes(out.byteLength)}).`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Extraction failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSplitAllZip = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    setStatus(null);
    try {
      const singles = await splitPdfToSinglePages(pdfBytes);
      const stem = fileName.replace(/\.pdf$/i, '');
      await downloadZipFiles(
        singles.map((s) => ({
          name: `${stem}_page_${String(s.pageNumber).padStart(2, '0')}.pdf`,
          data: s.bytes,
        })),
        `${stem}_split_pages.zip`,
      );
      setStatus({
        kind: 'success',
        text: `Bundled ${singles.length} individual PDFs into ${stem}_split_pages.zip.`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'ZIP split failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <header className="tool-header">
        <div>
          <h1 className="tool-title">Split &amp; Extract Pages</h1>
          <p className="tool-desc">
            Select specific pages visually or by range (e.g. 1-3, 5) to extract a subset, or burst every page into a ZIP archive.
          </p>
        </div>

        {pdfBytes && (
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setPdfBytes(null);
                setThumbs([]);
                setSelected(new Set());
                setStatus(null);
              }}
            >
              Change file
            </button>
            <button type="button" className="btn" disabled={busy} onClick={handleSplitAllZip}>
              <Archive size={15} />
              Burst all to ZIP
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || selected.size === 0}
              onClick={handleExtractSelected}
            >
              <Download size={15} />
              Extract selected ({selected.size})
            </button>
          </div>
        )}
      </header>

      <StatusBanner status={status} onDismiss={() => setStatus(null)} />

      {!pdfBytes ? (
        <DropZone
          accept=".pdf,application/pdf"
          title="Drop a PDF to split or extract pages"
          hint="Click thumbnails or enter page ranges like 1-2, 4."
          buttonLabel="Select PDF"
          sampleLabel="Load Sample PDF"
          busy={busy}
          onFiles={handleFiles}
          onLoadSample={handleLoadSample}
        />
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar-group">
              <span className="meta-pill">{fileName}</span>
              <span className="meta-pill">
                {selected.size} / {thumbs.length} selected
              </span>
            </div>

            <div className="toolbar-group">
              <input
                type="text"
                className="input mono"
                style={{ width: 150, flex: '1 1 120px' }}
                value={rangeText}
                onChange={(e) => setRangeText(e.target.value)}
                placeholder="e.g. 1-3, 5"
                aria-label="Page range"
              />
              <button type="button" className="btn btn-sm" onClick={applyRange}>
                Apply range
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setSelected(new Set(thumbs.map((t) => t.pageIndex)))}
              >
                All
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setSelected(new Set())}
              >
                None
              </button>
            </div>
          </div>

          <div className="page-grid">
            {thumbs.map((page) => {
              const isSelected = selected.has(page.pageIndex);
              return (
                <div
                  key={page.pageIndex}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  className={`page-card selectable${isSelected ? ' selected' : ''}`}
                  onClick={() => togglePage(page.pageIndex)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      togglePage(page.pageIndex);
                    }
                  }}
                >
                  <div className="page-thumb-frame">
                    <span className="page-badge">{page.pageIndex + 1}</span>
                    <img src={page.dataUrl} alt={`Page ${page.pageIndex + 1}`} />
                  </div>
                  <div className="page-card-footer">
                    <span className="page-source-label">Page {page.pageIndex + 1}</span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: isSelected ? 'var(--accent)' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {isSelected && <Check size={13} />}
                      {isSelected ? 'Included' : 'Skipped'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

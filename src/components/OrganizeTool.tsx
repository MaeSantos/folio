import {
  ArrowLeft,
  ArrowRight,
  Download,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { downloadPdfBytes, formatBytes } from '../lib/download';
import { generateSamplePdf, mergeAndOrganizePdfs } from '../lib/pdfEngine';
import type { PagePlanItem } from '../lib/pdfEngine';
import { renderPdfThumbnails } from '../lib/pdfRenderer';
import { DropZone } from './DropZone';
import { StatusBanner } from './StatusBanner';
import type { StatusMessage } from './StatusBanner';

interface LoadedPdfSource {
  name: string;
  bytes: Uint8Array;
}

interface VisualPageCard {
  id: string;
  sourceIndex: number;
  sourceName: string;
  pageIndex: number;
  rotationDelta: number;
  thumbUrl: string;
}

export function OrganizeTool() {
  const [sources, setSources] = useState<LoadedPdfSource[]>([]);
  const [pages, setPages] = useState<VisualPageCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusMessage | null>(null);

  const appendPdfEntries = async (entries: Array<{ name: string; bytes: Uint8Array }>) => {
    setBusy(true);
    setStatus(null);
    try {
      const startSourceIndex = sources.length;
      const nextSources = [...sources];
      const addedCards: VisualPageCard[] = [];

      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        const sourceIdx = startSourceIndex + i;
        nextSources.push(entry);
        const thumbs = await renderPdfThumbnails(entry.bytes, 0.42);
        for (const t of thumbs) {
          addedCards.push({
            id: `${sourceIdx}-${t.pageIndex}-${Math.random().toString(36).slice(2, 8)}`,
            sourceIndex: sourceIdx,
            sourceName: entry.name,
            pageIndex: t.pageIndex,
            rotationDelta: 0,
            thumbUrl: t.dataUrl,
          });
        }
      }

      setSources(nextSources);
      setPages((prev) => [...prev, ...addedCards]);
      setStatus({
        kind: 'info',
        text: `Loaded ${addedCards.length} ${addedCards.length === 1 ? 'page' : 'pages'} locally in browser memory.`,
      });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not read PDF file.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = async (files: File[]) => {
    const pdfFiles = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (pdfFiles.length === 0) {
      setStatus({ kind: 'error', text: 'Please select one or more PDF files.' });
      return;
    }
    const entries = await Promise.all(
      pdfFiles.map(async (f) => ({
        name: f.name,
        bytes: new Uint8Array(await f.arrayBuffer()),
      })),
    );
    await appendPdfEntries(entries);
  };

  const handleLoadSample = async () => {
    const bytes = await generateSamplePdf();
    await appendPdfEntries([{ name: 'project_atlas_brief.pdf', bytes }]);
  };

  const movePage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const rotatePage = (index: number) => {
    setPages((prev) =>
      prev.map((card, i) =>
        i === index ? { ...card, rotationDelta: (card.rotationDelta + 90) % 360 } : card,
      ),
    );
  };

  const deletePage = (index: number) => {
    setPages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleExport = async () => {
    if (pages.length === 0) return;
    setBusy(true);
    setStatus(null);
    try {
      const plan: PagePlanItem[] = pages.map((p) => ({
        sourceIndex: p.sourceIndex,
        pageIndex: p.pageIndex,
        rotationDelta: p.rotationDelta,
      }));
      const outBytes = await mergeAndOrganizePdfs(
        sources.map((s) => s.bytes),
        plan,
      );
      const outName =
        sources.length === 1
          ? sources[0].name.replace(/\.pdf$/i, '_organized.pdf')
          : 'folio_merged.pdf';
      downloadPdfBytes(outBytes, outName);
      setStatus({
        kind: 'success',
        text: `Exported ${outName} (${pages.length} ${pages.length === 1 ? 'page' : 'pages'}, ${formatBytes(outBytes.byteLength)}).`,
      });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to build merged PDF.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    setSources([]);
    setPages([]);
    setStatus(null);
  };

  const totalSourceBytes = sources.reduce((acc, s) => acc + s.bytes.byteLength, 0);

  return (
    <div>
      <header className="tool-header">
        <div>
          <h1 className="tool-title">Merge &amp; Organize Pages</h1>
          <p className="tool-desc">
            Combine multiple PDFs, reorder pages, rotate 90°, or drop unwanted sheets before exporting.
          </p>
        </div>

        {pages.length > 0 && (
          <div className="header-actions">
            <button type="button" className="btn btn-ghost" onClick={handleClear} disabled={busy}>
              Clear all
            </button>
            <button type="button" className="btn btn-primary" onClick={handleExport} disabled={busy}>
              <Download size={15} />
              Export PDF ({pages.length})
            </button>
          </div>
        )}
      </header>

      <StatusBanner status={status} onDismiss={() => setStatus(null)} />

      {pages.length === 0 ? (
        <DropZone
          accept=".pdf,application/pdf"
          multiple
          title="Drop one or more PDF files here"
          hint="All page rendering and merging runs locally in your browser."
          buttonLabel="Select PDFs"
          sampleLabel="Load Sample PDF"
          busy={busy}
          onFiles={handleFiles}
          onLoadSample={handleLoadSample}
        />
      ) : (
        <>
          <div className="toolbar">
            <div className="toolbar-group">
              <span className="meta-pill">
                {sources.length} file{sources.length === 1 ? '' : 's'}
              </span>
              <span className="meta-pill">
                {pages.length} page{pages.length === 1 ? '' : 's'}
              </span>
              <span className="meta-pill">{formatBytes(totalSourceBytes)}</span>
            </div>

            <div className="toolbar-group">
              <DropZone
                accept=".pdf,application/pdf"
                multiple
                compact
                title="Add another PDF to merge"
                hint="Pages append to the end"
                buttonLabel="Add PDF"
                busy={busy}
                onFiles={handleFiles}
              />
            </div>
          </div>

          <div className="page-grid">
            {pages.map((card, idx) => (
              <div key={card.id} className="page-card">
                <div className="page-thumb-frame">
                  <span className="page-badge">{idx + 1}</span>
                  <img
                    src={card.thumbUrl}
                    alt={`Page ${idx + 1} from ${card.sourceName}`}
                    style={{ transform: `rotate(${card.rotationDelta}deg)` }}
                  />
                </div>

                <div className="page-card-footer">
                  <span className="page-source-label" title={`${card.sourceName} · p.${card.pageIndex + 1}`}>
                    {card.sourceName} · p.{card.pageIndex + 1}
                  </span>
                </div>

                <div className="page-actions" style={{ justifyContent: 'space-between' }}>
                  <div className="page-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      title="Move left"
                      aria-label="Move page left"
                      disabled={idx === 0}
                      onClick={() => movePage(idx, -1)}
                    >
                      <ArrowLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Move right"
                      aria-label="Move page right"
                      disabled={idx === pages.length - 1}
                      onClick={() => movePage(idx, 1)}
                    >
                      <ArrowRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Rotate 90° clockwise"
                      aria-label="Rotate page"
                      onClick={() => rotatePage(idx)}
                    >
                      <RotateCw size={14} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Remove page"
                    aria-label="Remove page"
                    onClick={() => deletePage(idx)}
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

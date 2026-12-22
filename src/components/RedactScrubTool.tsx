import { ChevronLeft, ChevronRight, Download, Eraser, ShieldAlert, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { downloadPdfBytes, formatBytes } from '../lib/download';
import {
  generateSamplePdf,
  inspectPdfMetadata,
  replacePagesWithRasterizedPngs,
  scrubPdfMetadata,
} from '../lib/pdfEngine';
import type { PdfMetadataInfo } from '../lib/pdfEngine';
import { rasterizePageWithRedactions, renderPdfPageToDataUrl } from '../lib/pdfRenderer';
import type { RedactionBox, RenderedPage } from '../lib/pdfRenderer';
import { DropZone } from './DropZone';
import { StatusBanner } from './StatusBanner';
import type { StatusMessage } from './StatusBanner';

interface DragDraft {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

export function RedactScrubTool() {
  const [fileName, setFileName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [meta, setMeta] = useState<PdfMetadataInfo | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [rendered, setRendered] = useState<RenderedPage | null>(null);
  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [draft, setDraft] = useState<DragDraft | null>(null);
  const [scrubOnExport, setScrubOnExport] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<StatusMessage | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;
    renderPdfPageToDataUrl(pdfBytes, pageIndex, 1.35)
      .then((page) => {
        if (!cancelled) setRendered(page);
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Preview failed.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, pageIndex]);

  const loadPdf = async (name: string, bytes: Uint8Array) => {
    setBusy(true);
    setStatus(null);
    try {
      const info = await inspectPdfMetadata(bytes);
      setFileName(name);
      setPdfBytes(bytes);
      setMeta(info);
      setPageIndex(0);
      setBoxes([]);
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to inspect PDF.' });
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

  const relPos = (e: PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(rect.width, 1))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(rect.height, 1))),
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = relPos(e);
    setDraft({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draft || !stageRef.current) return;
    const pt = relPos(e);
    setDraft({ ...draft, curX: pt.x, curY: pt.y });
  };

  const handlePointerUp = () => {
    if (!draft) return;
    const xPct = Math.min(draft.startX, draft.curX);
    const yPct = Math.min(draft.startY, draft.curY);
    const wPct = Math.abs(draft.curX - draft.startX);
    const hPct = Math.abs(draft.curY - draft.startY);
    setDraft(null);
    if (wPct > 0.012 && hPct > 0.008) {
      setBoxes((prev) => [
        ...prev,
        {
          id: `${pageIndex}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageIndex,
          xPct,
          yPct,
          wPct,
          hPct,
        },
      ]);
    }
  };

  const pageBoxes = boxes.filter((b) => b.pageIndex === pageIndex);

  const handleScrubMetadataOnly = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    setStatus(null);
    try {
      const cleaned = await scrubPdfMetadata(pdfBytes);
      const outName = fileName.replace(/\.pdf$/i, '_scrubbed.pdf');
      downloadPdfBytes(cleaned, outName);
      setPdfBytes(cleaned);
      setMeta(await inspectPdfMetadata(cleaned));
      setStatus({
        kind: 'success',
        text: `Stripped all PDF metadata fields and exported ${outName} (${formatBytes(cleaned.byteLength)}).`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Scrub failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleBurnAndExport = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    setStatus(null);
    try {
      const affectedPages = Array.from(new Set(boxes.map((b) => b.pageIndex)));
      let outBytes = pdfBytes;

      if (affectedPages.length > 0) {
        const replacements = new Map<number, Uint8Array>();
        for (const pIdx of affectedPages) {
          const png = await rasterizePageWithRedactions(pdfBytes, pIdx, boxes, 2.0);
          replacements.set(pIdx, png);
        }
        outBytes = await replacePagesWithRasterizedPngs(outBytes, replacements);
      }

      if (scrubOnExport) {
        outBytes = await scrubPdfMetadata(outBytes);
      }

      const outName = fileName.replace(/\.pdf$/i, '_redacted.pdf');
      downloadPdfBytes(outBytes, outName);
      setStatus({
        kind: 'success',
        text: `Rasterized ${affectedPages.length} redacted ${affectedPages.length === 1 ? 'page' : 'pages'}${scrubOnExport ? ' + scrubbed metadata' : ''} → ${outName} (${formatBytes(outBytes.byteLength)}).`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Redaction export failed.' });
    } finally {
      setBusy(false);
    }
  };

  const metaFields: Array<[string, string]> = meta
    ? [
        ['Title', meta.title],
        ['Author', meta.author],
        ['Subject', meta.subject],
        ['Creator', meta.creator],
        ['Producer', meta.producer],
        ['Keywords', meta.keywords],
      ]
    : [];

  const populatedCount = metaFields.filter(([, v]) => Boolean(v.trim())).length;

  return (
    <div>
      <header className="tool-header">
        <div>
          <h1 className="tool-title">Permanent Redact &amp; Metadata Scrubber</h1>
          <p className="tool-desc">
            Draw boxes to burn redactions directly into rasterized page pixels (making underlying text unrecoverable) and strip hidden PDF metadata.
          </p>
        </div>

        {pdfBytes && (
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setPdfBytes(null);
                setMeta(null);
                setRendered(null);
                setBoxes([]);
                setStatus(null);
              }}
            >
              Change file
            </button>
          </div>
        )}
      </header>

      <StatusBanner status={status} onDismiss={() => setStatus(null)} />

      {!pdfBytes ? (
        <DropZone
          accept=".pdf,application/pdf"
          title="Drop a PDF to inspect metadata & redact"
          hint="Redacted pages are burned into 2x DPI PNG images so text cannot be copied out."
          buttonLabel="Select PDF"
          sampleLabel="Load Sample PDF"
          busy={busy}
          onFiles={handleFiles}
          onLoadSample={handleLoadSample}
        />
      ) : (
        <div className="workbench-split">
          <div className="controls-stack">
            <div className="panel controls-stack">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ShieldAlert size={15} />
                  Hidden Metadata Audit
                </strong>
                <span className={`meta-pill${populatedCount === 0 ? ' success' : ''}`}>
                  {populatedCount === 0 ? 'Clean' : `${populatedCount} found`}
                </span>
              </div>

              <table className="meta-table">
                <tbody>
                  {metaFields.map(([label, val]) => (
                    <tr key={label}>
                      <th>{label}</th>
                      <td>
                        {val.trim() ? val : <span className="meta-empty">empty</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={handleScrubMetadataOnly}
              >
                <Eraser size={15} />
                Scrub Metadata &amp; Export
              </button>
            </div>

            <div className="panel controls-stack">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 13.5 }}>Burn-In Redactions</strong>
                <span className="meta-pill">{boxes.length} total</span>
              </div>

              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Click and drag across sensitive text on the page preview. Page {pageIndex + 1} currently has{' '}
                <span className="mono">{pageBoxes.length}</span> redaction box{pageBoxes.length === 1 ? '' : 'es'}.
              </p>

              <div className="toolbar-group">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={boxes.length === 0}
                  onClick={() => setBoxes((prev) => prev.slice(0, -1))}
                >
                  <Undo2 size={13} />
                  Undo box
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={pageBoxes.length === 0}
                  onClick={() => setBoxes((prev) => prev.filter((b) => b.pageIndex !== pageIndex))}
                >
                  <Trash2 size={13} />
                  Clear page
                </button>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={scrubOnExport}
                  onChange={(e) => setScrubOnExport(e.target.checked)}
                />
                Also scrub all PDF metadata on export
              </label>

              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || (boxes.length === 0 && !scrubOnExport)}
                onClick={handleBurnAndExport}
              >
                <Download size={15} />
                Burn Redactions &amp; Export ({boxes.length})
              </button>
            </div>
          </div>

          <div className="sheet-stage">
            <div className="sheet-nav">
              <span className="meta-pill">{fileName}</span>
              <div className="toolbar-group">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Previous page"
                  disabled={pageIndex <= 0}
                  onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                >
                  <ChevronLeft size={15} />
                </button>
                <span className="mono" style={{ fontSize: 12.5 }}>
                  Page {pageIndex + 1} / {meta?.pageCount ?? 1}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Next page"
                  disabled={pageIndex >= (meta?.pageCount ?? 1) - 1}
                  onClick={() => setPageIndex((p) => Math.min((meta?.pageCount ?? 1) - 1, p + 1))}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>

            {rendered ? (
              <div
                ref={stageRef}
                className="sheet-canvas-wrap crosshair"
                style={{ touchAction: 'none' }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => setDraft(null)}
              >
                <img
                  src={rendered.dataUrl}
                  alt={`Redact preview page ${pageIndex + 1}`}
                  className="sheet-img"
                  draggable={false}
                />

                {pageBoxes.map((box) => (
                  <div
                    key={box.id}
                    className="redaction-rect"
                    style={{
                      left: `${box.xPct * 100}%`,
                      top: `${box.yPct * 100}%`,
                      width: `${box.wPct * 100}%`,
                      height: `${box.hPct * 100}%`,
                    }}
                  />
                ))}

                {draft && (
                  <div
                    className="redaction-rect draft"
                    style={{
                      left: `${Math.min(draft.startX, draft.curX) * 100}%`,
                      top: `${Math.min(draft.startY, draft.curY) * 100}%`,
                      width: `${Math.abs(draft.curX - draft.startX) * 100}%`,
                      height: `${Math.abs(draft.curY - draft.startY) * 100}%`,
                    }}
                  />
                )}
              </div>
            ) : (
              <div style={{ padding: 60, color: 'var(--text-muted)' }}>Rendering page...</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

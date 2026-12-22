import { ChevronLeft, ChevronRight, Download, PenTool, Stamp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { downloadPdfBytes, formatBytes } from '../lib/download';
import {
  applyWatermarkAndNumbers,
  generateSamplePdf,
  inspectPdfMetadata,
  stampSignatureOnPdf,
} from '../lib/pdfEngine';
import { renderPdfPageToDataUrl } from '../lib/pdfRenderer';
import type { RenderedPage } from '../lib/pdfRenderer';
import { DropZone } from './DropZone';
import { SignaturePad } from './SignaturePad';

type SubMode = 'watermark' | 'sign';

export function WatermarkSignTool() {
  const [mode, setMode] = useState<SubMode>('watermark');
  const [fileName, setFileName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [rendered, setRendered] = useState<RenderedPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'info' | 'success' | 'error'; text: string } | null>(null);

  // Watermark options
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmSize, setWmSize] = useState(44);
  const [wmOpacity, setWmOpacity] = useState(0.22);
  const [wmAngle, setWmAngle] = useState(-35);
  const [wmTiled, setWmTiled] = useState(false);
  const [wmColor, setWmColor] = useState('#9A3412');
  const [addPageNumbers, setAddPageNumbers] = useState(true);

  // Signature state
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigBytes, setSigBytes] = useState<Uint8Array | null>(null);
  const [sigX, setSigX] = useState(0.1);
  const [sigY, setSigY] = useState(0.62);
  const [sigWidth, setSigWidth] = useState(0.3);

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

  const loadPdf = async (name: string, bytes: Uint8Array, jumpToLast = false) => {
    setBusy(true);
    setStatus(null);
    try {
      const info = await inspectPdfMetadata(bytes);
      setFileName(name);
      setPdfBytes(bytes);
      setPageCount(info.pageCount);
      setPageIndex(jumpToLast && info.pageCount > 0 ? info.pageCount - 1 : 0);
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Unable to load PDF.' });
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
    await loadPdf('project_atlas_brief.pdf', bytes, mode === 'sign');
  };

  const handleStageClick = (e: MouseEvent<HTMLDivElement>) => {
    if (mode !== 'sign' || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const clickX = (e.clientX - rect.left) / rect.width;
    const clickY = (e.clientY - rect.top) / rect.height;
    setSigX(Math.max(0.02, Math.min(1 - sigWidth, clickX - sigWidth / 2)));
    setSigY(Math.max(0.02, Math.min(0.88, clickY - 0.05)));
  };

  const handleExportWatermark = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    setStatus(null);
    try {
      const out = await applyWatermarkAndNumbers(pdfBytes, {
        text: wmText,
        fontSize: wmSize,
        opacity: wmOpacity,
        angleDeg: wmAngle,
        tiled: wmTiled,
        colorHex: wmColor,
        addPageNumbers,
      });
      const outName = fileName.replace(/\.pdf$/i, '_watermarked.pdf');
      downloadPdfBytes(out, outName);
      setStatus({
        kind: 'success',
        text: `Exported ${outName} (${formatBytes(out.byteLength)}).`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExportSigned = async () => {
    if (!pdfBytes || !sigBytes) return;
    setBusy(true);
    setStatus(null);
    try {
      const out = await stampSignatureOnPdf(pdfBytes, sigBytes, {
        pageIndex,
        xPct: sigX,
        yPct: sigY,
        widthPct: sigWidth,
      });
      const outName = fileName.replace(/\.pdf$/i, '_signed.pdf');
      downloadPdfBytes(out, outName);
      setStatus({
        kind: 'success',
        text: `Stamped signature on page ${pageIndex + 1} and exported ${outName} (${formatBytes(out.byteLength)}).`,
      });
    } catch (err) {
      setStatus({ kind: 'error', text: err instanceof Error ? err.message : 'Signing failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <header className="tool-header">
        <div>
          <h1 className="tool-title">Watermark &amp; Sign PDF</h1>
          <p className="tool-desc">
            Stamp diagonal or tiled text watermarks, add page numbers, or place a handwritten signature on any page.
          </p>
        </div>

        <div className="header-actions">
          <div className="segmented" role="tablist" aria-label="Tool mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'watermark'}
              className={mode === 'watermark' ? 'active' : ''}
              onClick={() => setMode('watermark')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Stamp size={13} /> Watermark
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'sign'}
              className={mode === 'sign' ? 'active' : ''}
              onClick={() => setMode('sign')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <PenTool size={13} /> Sign PDF
              </span>
            </button>
          </div>

          {pdfBytes && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setPdfBytes(null);
                setRendered(null);
                setStatus(null);
              }}
            >
              Change file
            </button>
          )}
        </div>
      </header>

      {status && (
        <div className={`status-banner ${status.kind === 'info' ? '' : status.kind}`}>
          {status.text}
        </div>
      )}

      {!pdfBytes ? (
        <DropZone
          accept=".pdf,application/pdf"
          title="Drop a PDF to watermark or sign"
          hint="Live page preview updates as you adjust placement and opacity."
          buttonLabel="Select PDF"
          sampleLabel="Load Sample PDF"
          busy={busy}
          onFiles={handleFiles}
          onLoadSample={handleLoadSample}
        />
      ) : (
        <div className="workbench-split">
          <div className="panel controls-stack">
            {mode === 'watermark' ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="wm-text">
                    Watermark text
                  </label>
                  <input
                    id="wm-text"
                    type="text"
                    className="input"
                    value={wmText}
                    onChange={(e) => setWmText(e.target.value)}
                    placeholder="e.g. CONFIDENTIAL"
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="wm-size">
                    <span>Font size</span>
                    <span className="mono">{wmSize}pt</span>
                  </label>
                  <input
                    id="wm-size"
                    type="range"
                    className="range-input"
                    min={18}
                    max={84}
                    value={wmSize}
                    onChange={(e) => setWmSize(Number(e.target.value))}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="wm-opacity">
                    <span>Opacity</span>
                    <span className="mono">{Math.round(wmOpacity * 100)}%</span>
                  </label>
                  <input
                    id="wm-opacity"
                    type="range"
                    className="range-input"
                    min={0.08}
                    max={0.6}
                    step={0.02}
                    value={wmOpacity}
                    onChange={(e) => setWmOpacity(Number(e.target.value))}
                  />
                </div>

                <div className="field-row">
                  <div className="field">
                    <label className="field-label" htmlFor="wm-angle">
                      <span>Angle</span>
                      <span className="mono">{wmAngle}°</span>
                    </label>
                    <input
                      id="wm-angle"
                      type="range"
                      className="range-input"
                      min={-60}
                      max={60}
                      step={5}
                      value={wmAngle}
                      onChange={(e) => setWmAngle(Number(e.target.value))}
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="wm-color">
                      Ink color
                    </label>
                    <input
                      id="wm-color"
                      type="color"
                      className="input"
                      style={{ height: 36, padding: 4 }}
                      value={wmColor}
                      onChange={(e) => setWmColor(e.target.value)}
                    />
                  </div>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={wmTiled}
                    onChange={(e) => setWmTiled(e.target.checked)}
                  />
                  Tile watermark across full page
                </label>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={addPageNumbers}
                    onChange={(e) => setAddPageNumbers(e.target.checked)}
                  />
                  Add &ldquo;Page X of Y&rdquo; footer
                </label>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || (!wmText.trim() && !addPageNumbers)}
                  onClick={handleExportWatermark}
                >
                  <Download size={15} />
                  Apply &amp; Export PDF
                </button>
              </>
            ) : (
              <>
                <SignaturePad
                  onChange={(url, bytes) => {
                    setSigDataUrl(url);
                    setSigBytes(bytes);
                  }}
                />

                <div className="field">
                  <label className="field-label" htmlFor="sig-width">
                    <span>Signature width</span>
                    <span className="mono">{Math.round(sigWidth * 100)}% of page</span>
                  </label>
                  <input
                    id="sig-width"
                    type="range"
                    className="range-input"
                    min={0.12}
                    max={0.55}
                    step={0.01}
                    value={sigWidth}
                    onChange={(e) => setSigWidth(Number(e.target.value))}
                  />
                </div>

                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Click anywhere on the document preview to position your signature on Page {pageIndex + 1}.
                </p>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !sigBytes}
                  onClick={handleExportSigned}
                >
                  <Download size={15} />
                  Stamp &amp; Export Signed PDF
                </button>
              </>
            )}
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
                  Page {pageIndex + 1} / {pageCount}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Next page"
                  disabled={pageIndex >= pageCount - 1}
                  onClick={() => setPageIndex((p) => Math.min(pageCount - 1, p + 1))}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>

            {rendered ? (
              <div
                ref={stageRef}
                className={`sheet-canvas-wrap${mode === 'sign' ? ' crosshair' : ''}`}
                onClick={handleStageClick}
                style={{ overflow: 'hidden' }}
              >
                <img
                  src={rendered.dataUrl}
                  alt={`Preview of page ${pageIndex + 1}`}
                  className="sheet-img"
                />

                {mode === 'watermark' && wmText.trim() && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                      display: wmTiled ? 'grid' : 'flex',
                      gridTemplateColumns: wmTiled ? 'repeat(2, 1fr)' : undefined,
                      alignItems: 'center',
                      justifyContent: 'center',
                      placeItems: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {(wmTiled ? [0, 1, 2, 3, 4, 5] : [0]).map((idx) => (
                      <span
                        key={idx}
                        style={{
                          color: wmColor,
                          opacity: wmOpacity,
                          fontSize: Math.max(14, Math.round(wmSize * 0.72)),
                          fontWeight: 700,
                          transform: `rotate(${-wmAngle}deg)`,
                          whiteSpace: 'nowrap',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {wmText}
                      </span>
                    ))}
                  </div>
                )}

                {mode === 'watermark' && addPageNumbers && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      bottom: 10,
                      left: 0,
                      right: 0,
                      textAlign: 'center',
                      fontSize: 10,
                      color: '#555555',
                      pointerEvents: 'none',
                    }}
                  >
                    Page {pageIndex + 1} of {pageCount}
                  </div>
                )}

                {mode === 'sign' && sigDataUrl && (
                  <div
                    className="sig-overlay"
                    style={{
                      left: `${sigX * 100}%`,
                      top: `${sigY * 100}%`,
                      width: `${sigWidth * 100}%`,
                    }}
                  >
                    <img src={sigDataUrl} alt="Placed signature preview" />
                  </div>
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

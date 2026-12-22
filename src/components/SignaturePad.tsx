import { RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';

interface Stroke {
  color: string;
  points: Array<{ x: number; y: number }>;
}

interface SignaturePadProps {
  onChange: (dataUrl: string | null, pngBytes: Uint8Array | null) => void;
}

const INK_COLORS = [
  { label: 'Black Ink', hex: '#141413' },
  { label: 'Navy Ink', hex: '#1E3A8A' },
  { label: 'Crimson Ink', hex: '#9A3412' },
];

export function SignaturePad({ onChange }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inkColor, setInkColor] = useState(INK_COLORS[0].hex);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const drawingRef = useRef(false);
  const activeStrokeRef = useRef<Stroke | null>(null);

  const redraw = (allStrokes: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;

    for (const stroke of allStrokes) {
      if (stroke.points.length === 0) continue;
      ctx.strokeStyle = stroke.color;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i += 1) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      if (stroke.points.length === 1) {
        ctx.lineTo(stroke.points[0].x + 0.5, stroke.points[0].y + 0.5);
      }
      ctx.stroke();
    }
  };

  const emitSignature = (nextStrokes: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas || nextStrokes.length === 0) {
      onChange(null, null);
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    canvas.toBlob(async (blob) => {
      if (!blob) {
        onChange(null, null);
        return;
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      onChange(dataUrl, bytes);
    }, 'image/png');
  };

  useEffect(() => {
    redraw(strokes);
  }, [strokes]);

  const pointFromEvent = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(rect.width, 1);
    const scaleY = canvas.height / Math.max(rect.height, 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = pointFromEvent(e);
    activeStrokeRef.current = { color: inkColor, points: [pt] };
    redraw([...strokes, activeStrokeRef.current]);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    activeStrokeRef.current.points.push(pointFromEvent(e));
    redraw([...strokes, activeStrokeRef.current]);
  };

  const finishStroke = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    drawingRef.current = false;
    const next = [...strokes, activeStrokeRef.current];
    activeStrokeRef.current = null;
    setStrokes(next);
    redraw(next);
    emitSignature(next);
  };

  const handleUndo = () => {
    const next = strokes.slice(0, -1);
    setStrokes(next);
    redraw(next);
    emitSignature(next);
  };

  const handleClear = () => {
    setStrokes([]);
    redraw([]);
    onChange(null, null);
  };

  return (
    <div className="field">
      <div className="field-label">
        <span>Draw signature</span>
        <div className="ink-swatches">
          {INK_COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              aria-label={c.label}
              title={c.label}
              className={`ink-swatch${inkColor === c.hex ? ' active' : ''}`}
              style={{ backgroundColor: c.hex }}
              onClick={() => setInkColor(c.hex)}
            />
          ))}
        </div>
      </div>

      <div className="sig-pad-frame">
        <canvas
          ref={canvasRef}
          width={560}
          height={240}
          className="sig-pad-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>

      <div className="toolbar-group" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {strokes.length === 0 ? 'Sign inside the box above' : `${strokes.length} stroke${strokes.length === 1 ? '' : 's'}`}
        </span>
        <div className="toolbar-group">
          <button
            type="button"
            className="btn btn-sm"
            disabled={strokes.length === 0}
            onClick={handleUndo}
          >
            <RotateCcw size={13} />
            Undo
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={strokes.length === 0}
            onClick={handleClear}
          >
            <Trash2 size={13} />
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}

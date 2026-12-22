import { FileUp, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import type { DragEvent } from 'react';

interface DropZoneProps {
  accept: string;
  multiple?: boolean;
  title: string;
  hint: string;
  buttonLabel?: string;
  sampleLabel?: string;
  compact?: boolean;
  busy?: boolean;
  onFiles: (files: File[]) => void;
  onLoadSample?: () => void;
}

export function DropZone({
  accept,
  multiple = false,
  title,
  hint,
  buttonLabel = 'Choose file',
  sampleLabel,
  compact = false,
  busy = false,
  onFiles,
  onLoadSample,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const list = Array.from(e.dataTransfer.files);
    if (list.length > 0) {
      onFiles(multiple ? list : [list[0]]);
    }
  };

  return (
    <div
      className={`dropzone${compact ? ' compact' : ''}${dragging ? ' dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          if (list.length > 0) onFiles(list);
          e.target.value = '';
        }}
      />

      <div>
        {!compact && (
          <div className="dropzone-icon" aria-hidden="true">
            <FileUp size={20} />
          </div>
        )}
        <p className="dropzone-title">{title}</p>
        <p className="dropzone-hint">{hint}</p>
      </div>

      <div className="dropzone-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <FileUp size={15} />
          {buttonLabel}
        </button>

        {onLoadSample && sampleLabel && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onLoadSample}
          >
            <Sparkles size={15} />
            {sampleLabel}
          </button>
        )}
      </div>
    </div>
  );
}

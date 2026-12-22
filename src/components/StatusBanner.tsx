import { X } from 'lucide-react';

export interface StatusMessage {
  kind: 'info' | 'success' | 'error';
  text: string;
}

interface StatusBannerProps {
  status: StatusMessage | null;
  onDismiss: () => void;
}

export function StatusBanner({ status, onDismiss }: StatusBannerProps) {
  if (!status) return null;
  return (
    <div
      role={status.kind === 'error' ? 'alert' : 'status'}
      className={`status-banner ${status.kind === 'info' ? '' : status.kind}`}
    >
      <span>{status.text}</span>
      <button
        type="button"
        className="status-dismiss"
        aria-label="Dismiss notification"
        onClick={onDismiss}
      >
        <X size={15} />
      </button>
    </div>
  );
}

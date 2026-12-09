import React from "react";
import { AlertTriangle, X } from "lucide-react";

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmTone?: "haldi" | "danger" | "neem";
  busy?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  confirmTone = "haldi",
  busy = false,
  children,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  const confirmClass =
    confirmTone === "danger"
      ? "br-btn bg-kesari text-white"
      : confirmTone === "neem"
        ? "br-btn br-btn-neem"
        : "br-btn br-btn-haldi";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div className="w-full max-w-md rounded-xl border-2 border-ink bg-cream p-6 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-[#FFE7B3]">
              <AlertTriangle size={18} />
            </span>
            <div>
              <h2
                id="confirm-action-title"
                className="font-display text-2xl uppercase text-ink"
              >
                {title}
              </h2>
              <p className="mt-1 font-ui text-xs leading-relaxed text-ink/80">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
          >
            <X size={15} />
          </button>
        </div>

        {children && <div className="mt-4">{children}</div>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="br-btn bg-white px-4 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`${confirmClass} px-4 py-2 text-xs disabled:opacity-50`}
          >
            {busy ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

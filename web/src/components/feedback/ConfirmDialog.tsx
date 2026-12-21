import type { ReactNode } from "react";
import { Dialog } from "./Dialog";

type Props = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export const ConfirmDialog = ({ title, children, confirmLabel, danger, busy, onConfirm, onCancel }: Props) => (
  <Dialog title={title} onClose={onCancel}>
    <div className="dialog__body">{children}</div>
    <div className="dialog__actions">
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
      <button type="button" className={`btn ${danger ? "btn--danger" : "btn--primary"}`} onClick={onConfirm} disabled={busy}>
        {busy ? "Working…" : confirmLabel}
      </button>
    </div>
  </Dialog>
);

import { useEffect, useRef, type ReactNode } from "react";
import "./feedback.scss";

type Props = { title: string; onClose: () => void; children: ReactNode; wide?: boolean };

// A modal dialog: Escape and the backdrop close it, focus moves in on open.
export const Dialog = ({ title, onClose, children, wide }: Props) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog${wide ? " dialog--wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <h2 className="dialog__title">{title}</h2>
        {children}
      </div>
    </div>
  );
};

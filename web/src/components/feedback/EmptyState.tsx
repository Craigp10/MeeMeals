import type { ReactNode } from "react";
import "./feedback.scss";

export const EmptyState = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty-state">
    <h3>{title}</h3>
    {children ? <div>{children}</div> : null}
  </div>
);

// Shown when a query fails: says what happened and offers a retry.
export const QueryError = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="empty-state empty-state--error" role="alert">
    <h3>Couldn't load this</h3>
    <p>{message}</p>
    {onRetry ? (
      <button type="button" className="btn" onClick={onRetry}>
        Try again
      </button>
    ) : null}
  </div>
);

import "./feedback.scss";

// Placeholder blocks while a query loads.
export const Skeleton = ({ rows = 3, height = 56 }: { rows?: number; height?: number }) => (
  <div className="skeletons" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="skeleton" style={{ height }} />
    ))}
  </div>
);

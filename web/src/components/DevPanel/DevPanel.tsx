import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { mockControls } from "../../api";

// Dev-only switches for the mock API, so loading and error states can be seen for real.
export const DevPanel = () => {
  const qc = useQueryClient();
  const [flags, setFlags] = useState(mockControls.get());
  if (!import.meta.env.DEV) return null;
  const update = (patch: Partial<typeof flags>) => {
    mockControls.set(patch);
    setFlags(mockControls.get());
    if (patch.forceError === false) qc.invalidateQueries();
  };
  return (
    <div style={{ position: "fixed", left: 8, bottom: 8, zIndex: 150, background: "#2a1f1a", color: "#fffbf5", padding: "6px 10px", borderRadius: 8, fontSize: 12, display: "flex", gap: 10, alignItems: "center" }}>
      <strong>Mock API</strong>
      <label>
        <input type="checkbox" checked={flags.forceError} onChange={(e) => update({ forceError: e.target.checked })} /> force errors
      </label>
      <label>
        latency{" "}
        <input type="number" min={0} step={100} value={flags.latencyMs} style={{ width: 60 }} onChange={(e) => update({ latencyMs: Math.max(0, Number(e.target.value) || 0) })} />
        ms
      </label>
    </div>
  );
};

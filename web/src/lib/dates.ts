import dayjs from "dayjs";

export const ISO = "YYYY-MM-DD";
export type ViewMode = "day" | "week" | "month";

// Weeks start on Sunday, matching the carried-over screens.
export function visibleRange(mode: ViewMode, anchor: string): { from: string; to: string } {
  const d = dayjs(anchor);
  if (mode === "day") return { from: d.format(ISO), to: d.format(ISO) };
  if (mode === "week") return { from: d.startOf("week").format(ISO), to: d.endOf("week").format(ISO) };
  // Month view shows whole weeks so the grid is rectangular.
  return { from: d.startOf("month").startOf("week").format(ISO), to: d.endOf("month").endOf("week").format(ISO) };
}

export function daysInRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = dayjs(from); !d.isAfter(to, "day"); d = d.add(1, "day")) out.push(d.format(ISO));
  return out;
}

export function shiftAnchor(mode: ViewMode, anchor: string, dir: 1 | -1): string {
  return dayjs(anchor).add(dir, mode).format(ISO);
}

export function rangeLabel(mode: ViewMode, anchor: string): string {
  const d = dayjs(anchor);
  if (mode === "day") return d.format("dddd, MMM D, YYYY");
  if (mode === "month") return d.format("MMMM YYYY");
  return `${d.startOf("week").format("MMM D")} – ${d.endOf("week").format("MMM D, YYYY")}`;
}

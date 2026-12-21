import { useQuery } from "@tanstack/react-query";
import * as apis from "./api";

// Meal slots are user-defined data. Never hardcode slot names in the UI.
export const useSlots = () => {
  const query = useQuery({ queryKey: ["slots"], queryFn: async () => (await apis.listSlots()).data });
  const slots = [...(query.data ?? [])].sort((a, b) => a.position - b.position);
  return { ...query, slots };
};

// Accent for a slot, cycled by position so any number of slots renders. The
// colors themselves are $slot-accents in style/colors.scss; the class is
// slot-accent-N for N in 1..ACCENT_COUNT.
export const ACCENT_COUNT = 6;
export const slotAccentClass = (position: number) => `slot-accent-${((Math.max(1, position) - 1) % ACCENT_COUNT) + 1}`;

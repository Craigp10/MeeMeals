import type { Meal } from "../api/types";

export const allTags = (meals: Meal[]): string[] => [...new Set(meals.flatMap((m) => m.tags))].sort();

// Search over name, tags and ingredient names; optional single-tag filter.
export function filterMeals(meals: Meal[], query: string, tag: string | null): Meal[] {
  const q = query.trim().toLowerCase();
  return meals.filter((m) => {
    if (tag && !m.tags.includes(tag)) return false;
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.tags.some((t) => t.includes(q)) ||
      m.ingredients.some((i) => i.name.toLowerCase().includes(q))
    );
  });
}

export const formatAmount = (amount: number, unit: string) => {
  const n = Number.isInteger(amount) ? String(amount) : String(Math.round(amount * 100) / 100);
  return unit ? `${n} ${unit}` : n;
};

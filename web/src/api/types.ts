// Domain types in the shape of the M1 schema (docs/adr/002-mvp-definition.md).
// The mock in ./mock and the future HTTP calls both produce these.
export type Visibility = "public" | "private";

export type Ingredient = { position: number; name: string; amount: number; unit: string };
export type Step = { position: number; body: string };

export type Meal = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  visibility: Visibility;
  forked_from: string | null;
  prep_time_minutes: number | null;
  servings: number | null;
  ingredients: Ingredient[];
  steps: Step[];
  tags: string[];
  created_at: string;
};

export type MealInput = {
  name: string;
  description: string;
  visibility: Visibility;
  prep_time_minutes: number | null;
  servings: number | null;
  ingredients: { name: string; amount: number; unit: string }[];
  steps: string[];
  tags: string[];
};

export type Slot = { id: string; user_id: string; name: string; position: number };

// One row of the schedule. Keyed (date, slot_id, meal_id, position); `position`
// orders the meals inside one slot on one day. Dates are "YYYY-MM-DD".
export type ScheduledMeal = { date: string; slot_id: string; meal_id: string; position: number };
export type ScheduleKey = { date: string; slot_id: string; position: number };

export type ShoppingList = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  archived: boolean;
  created_at: string;
};

export type ShoppingListItem = {
  id: string;
  list_id: string;
  position: number;
  name: string;
  amount: number;
  unit: string;
  checked: boolean;
  is_manual: boolean;
};

export type ShoppingListDetail = { list: ShoppingList; items: ShoppingListItem[] };

export type User = { id: string; username: string; email: string };

// Caps ADR 002 fixes in Go; the mock enforces the same numbers.
export const MAX_LIST_RANGE_DAYS = 14;
export const MAX_ACTIVE_LISTS = 5;

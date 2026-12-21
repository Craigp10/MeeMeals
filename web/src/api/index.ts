// The app's API surface. Components call these functions and never fetch directly;
// real HTTP lives in ./client. Until the Go endpoints exist (MM-14, MM-15, MM-16)
// every function below is served by the mock in ./mock/db.ts, behind the same
// { status, data } envelope and the same ApiError that real HTTP produces, so
// wiring an endpoint later means changing one function body, not its signature.
import { ApiError, getHealth, type ApiResponse } from "./client";
import { DEV_USER_ID, MockDb } from "./mock/db";
import type { MealInput, ScheduleKey, User } from "./types";

export { getHealth };
export * from "./types";

const FLAGS_KEY = "meemeals.mock.flags";

type Flags = { forceError: boolean; latencyMs: number };

// Tests run with no latency; the browser gets enough to see loading states.
const DEFAULT_LATENCY_MS = import.meta.env.MODE === "test" ? 0 : 300;

function readFlags(): Flags {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(FLAGS_KEY) ?? "{}");
    return { forceError: !!raw.forceError, latencyMs: typeof raw.latencyMs === "number" ? raw.latencyMs : DEFAULT_LATENCY_MS };
  } catch {
    return { forceError: false, latencyMs: DEFAULT_LATENCY_MS };
  }
}

// Dev switches so loading and error states can be exercised for real.
export const mockControls = {
  get: readFlags,
  set(patch: Partial<Flags>) {
    try {
      globalThis.localStorage?.setItem(FLAGS_KEY, JSON.stringify({ ...readFlags(), ...patch }));
    } catch {
      // Flags are a dev convenience; ignore storage failures.
    }
  },
};

// Created lazily so importing this module never touches storage.
let db: MockDb | undefined;
const getDb = () => (db ??= new MockDb(globalThis.localStorage));

// Test hook: drop the cached db so the next call reloads from storage.
export const resetMockDb = () => {
  db = undefined;
};

async function call<T>(run: (db: MockDb) => T, status = 200): Promise<ApiResponse<T>> {
  const flags = readFlags();
  if (flags.latencyMs > 0) await new Promise((r) => setTimeout(r, flags.latencyMs));
  if (flags.forceError) throw new ApiError(500, "Something went wrong on our side. Please try again in a moment.");
  return { status, data: run(getDb()) };
}

// Auth is a no-op: there is always one dev user (see #51).
export const getCurrentUser = () => call<User>(() => ({ id: DEV_USER_ID, username: "dev", email: "" }));

export const listMeals = () => call((d) => d.listMeals());
export const createMeal = (input: MealInput) => call((d) => d.createMeal(input), 201);
export const updateMeal = (id: string, input: MealInput) => call((d) => d.updateMeal(id, input));
export const deleteMeal = (id: string) => call((d) => d.deleteMeal(id));
export const getMealUsage = (id: string) => call((d) => d.getMealUsage(id));

export const listSlots = () => call((d) => d.listSlots());
export const createSlot = (name: string) => call((d) => d.createSlot(name), 201);
export const renameSlot = (id: string, name: string) => call((d) => d.renameSlot(id, name));
export const reorderSlots = (ids: string[]) => call((d) => d.reorderSlots(ids));
export const deleteSlot = (id: string) => call((d) => d.deleteSlot(id));
export const getSlotUsage = (id: string) => call((d) => d.getSlotUsage(id));

// The whole range in one request.
export const getSchedule = (from: string, to: string) => call((d) => d.getSchedule(from, to));
export const addScheduledMeal = (date: string, slotId: string, mealId: string, index?: number) =>
  call((d) => d.addScheduledMeal(date, slotId, mealId, index), 201);
export const moveScheduledMeal = (from: ScheduleKey, to: { date: string; slot_id: string; index?: number }) =>
  call((d) => d.moveScheduledMeal(from, to));
export const removeScheduledMeal = (key: ScheduleKey) => call((d) => d.removeScheduledMeal(key));

export const listShoppingLists = (includeArchived = false) => call((d) => d.listShoppingLists(includeArchived));
export const generateShoppingList = (start: string, end: string, name?: string) =>
  call((d) => d.generateShoppingList(start, end, name), 201);
export const getShoppingList = (id: string) => call((d) => d.getShoppingList(id));
export const archiveShoppingList = (id: string) => call((d) => d.archiveShoppingList(id));
export const setItemChecked = (listId: string, itemId: string, checked: boolean) =>
  call((d) => d.setItemChecked(listId, itemId, checked));
export const addManualItem = (listId: string, input: { name: string; amount: number; unit: string }) =>
  call((d) => d.addManualItem(listId, input), 201);
export const deleteItem = (listId: string, itemId: string) => call((d) => d.deleteItem(listId, itemId));

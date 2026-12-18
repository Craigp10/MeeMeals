// The app's API surface. Components call these functions and never fetch directly;
// real HTTP lives in ./client. Until the Go API has the endpoints (#29-#32) and
// the screens are wired (#40-#42), these return stubbed data in the shape the
// carried-over screens already expect ({ status, data }).
import { getHealth, type ApiResponse } from "./client";
import { STUB_SLOTS, STUB_USER, stubStore, type Slot, type StubMeal } from "./stubs";

const ok = <T>(data: T): Promise<ApiResponse<T>> => Promise.resolve({ status: 200, data });

export { getHealth };

// Auth is a no-op for now: there is always one dev user (no sign-in flow).
export const getCurrentUser = () => ok(STUB_USER);

export const getSlots = () => ok<Slot[]>(STUB_SLOTS);

export const getUserMeals = (_payload?: unknown) => ok({ meals: stubStore.meals() });

export const createNewMeal = (payload: { meal: Partial<StubMeal> }) => {
  const meal = { ...payload.meal, _id: `meal-${Date.now()}`, isActive: true, date_created: new Date().toISOString() } as StubMeal;
  stubStore.setMeals([...stubStore.meals(), meal]);
  return ok({ meals: stubStore.meals() });
};

export const editMeal = (payload: { meal: Partial<StubMeal>; _id: string }) => {
  stubStore.setMeals(stubStore.meals().map((m) => (m._id === payload._id ? { ...m, ...payload.meal } : m)));
  return ok({ meals: stubStore.meals() });
};

export const deleteMeal = (payload: { meal_id: string }) => {
  stubStore.setMeals(stubStore.meals().filter((m) => m._id !== payload.meal_id));
  return ok({ meals: stubStore.meals() });
};

// Schedule for one date, keyed by slot id.
export const getDateMeals = (payload: { date: string; user_id?: string }) =>
  ok({ data: stubStore.schedule[payload.date] ?? {} });

export const saveCalendarChanges = (payload: { date: string; changes: Record<string, string>; user_id?: string }) => {
  stubStore.schedule[payload.date] = payload.changes;
  return ok({});
};

// Schedule for a week of dates, keyed by slot id.
export const pullCalendarWeek = (payload: { week: string[]; user_id?: string }) =>
  ok({
    meals: payload.week.map((day) => ({ day, pulled: true, ...(stubStore.schedule[day] ?? {}) })),
  });

const apis = {
  getCurrentUser,
  getSlots,
  getUserMeals,
  createNewMeal,
  editMeal,
  deleteMeal,
  getDateMeals,
  saveCalendarChanges,
  pullCalendarWeek,
};

export default apis;

// In-memory mock of the M1 API, persisted to a Storage so a reload shows the same
// state. It enforces the rules the Go API will: soft-deleted rows are never
// returned, caps error instead of evicting, positions stay contiguous.
// Every method is synchronous and throws ApiError; ../index.ts adds the
// { status, data } envelope, latency and the forced-error switch.
import { ApiError } from "../client";
import {
  MAX_ACTIVE_LISTS,
  MAX_LIST_RANGE_DAYS,
  type Meal,
  type MealInput,
  type ScheduleKey,
  type ScheduledMeal,
  type ShoppingList,
  type ShoppingListDetail,
  type ShoppingListItem,
  type Slot,
} from "../types";

export const DEV_USER_ID = "dev-user";
const STORAGE_KEY = "meemeals.mock.v1";

type StoredMeal = Meal & { deleted_at: string | null };
type StoredList = ShoppingList & { deleted_at: string | null };
type StoredItem = ShoppingListItem & { deleted_at: string | null };

type State = {
  seq: number;
  meals: StoredMeal[];
  slots: Slot[];
  schedule: ScheduledMeal[];
  lists: StoredList[];
  items: StoredItem[];
};

const DAY_MS = 86_400_000;
const parseDay = (d: string) => Date.parse(`${d}T00:00:00Z`);
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(parseDay(d));
export const daysBetweenInclusive = (start: string, end: string) => Math.round((parseDay(end) - parseDay(start)) / DAY_MS) + 1;

const bad = (message: string) => new ApiError(400, message);
const notFound = (what: string) => new ApiError(404, `That ${what} no longer exists. Refresh the page and try again.`);

export const aggregationKey = (name: string, unit: string) => `${name.trim().toLowerCase()}|${unit.trim().toLowerCase()}`;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function seedState(): State {
  const now = new Date().toISOString();
  const meal = (n: number, name: string, description: string, tags: string[], ings: [string, number, string][], steps: string[]): StoredMeal => ({
    id: `meal-${n}`,
    owner_id: DEV_USER_ID,
    name,
    description,
    visibility: "public",
    forked_from: null,
    prep_time_minutes: 10,
    servings: 2,
    ingredients: ings.map(([iname, amount, unit], i) => ({ position: i + 1, name: iname, amount, unit })),
    steps: steps.map((body, i) => ({ position: i + 1, body })),
    tags,
    created_at: now,
    deleted_at: null,
  });
  return {
    seq: 100,
    meals: [
      meal(1, "Overnight oats", "Oats, milk and berries.", ["quick", "vegetarian"], [["Oats", 1, "cup"], ["Milk", 1, "cup"], ["Berries", 0.5, "cup"]], ["Combine oats and milk.", "Chill overnight, top with berries."]),
      meal(2, "Chicken salad", "Simple salad.", ["quick"], [["Chicken breast", 2, "piece"], ["Lettuce", 1, "head"]], ["Cook the chicken.", "Slice and toss with lettuce."]),
    ],
    slots: [],
    schedule: [],
    lists: [],
    items: [],
  };
}

export class MockDb {
  private state: State;

  constructor(
    private storage: Pick<Storage, "getItem" | "setItem">,
    private userId = DEV_USER_ID,
  ) {
    this.state = this.load();
  }

  private load(): State {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as State;
    } catch {
      // Unreadable stored state: start fresh rather than crash the app.
    }
    return seedState();
  }

  private save() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      throw new ApiError(500, "Couldn't save your changes in this browser. Free up some space and try again.");
    }
  }

  private nextId(prefix: string) {
    this.state.seq += 1;
    return `${prefix}-${this.state.seq}`;
  }

  // ---- meals ----------------------------------------------------------------

  private liveMeals() {
    return this.state.meals.filter((m) => !m.deleted_at && m.owner_id === this.userId);
  }

  private publicMeal(m: StoredMeal): Meal {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { deleted_at, ...rest } = m;
    return clone(rest);
  }

  listMeals(): Meal[] {
    return this.liveMeals().map((m) => this.publicMeal(m));
  }

  private validateMeal(input: MealInput) {
    if (!input.name.trim()) throw bad("Give the meal a name before saving.");
    if (input.ingredients.some((i) => !i.name.trim())) throw bad("Every ingredient needs a name. Fill it in or remove the row.");
    if (input.ingredients.some((i) => !Number.isFinite(i.amount) || i.amount < 0)) throw bad("Ingredient amounts must be zero or more.");
  }

  private applyMeal(target: StoredMeal, input: MealInput) {
    target.name = input.name.trim();
    target.description = input.description.trim();
    target.visibility = input.visibility;
    target.prep_time_minutes = input.prep_time_minutes;
    target.servings = input.servings;
    target.ingredients = input.ingredients.map((i, idx) => ({ position: idx + 1, name: i.name.trim(), amount: i.amount, unit: i.unit.trim() }));
    target.steps = input.steps.filter((s) => s.trim()).map((body, idx) => ({ position: idx + 1, body: body.trim() }));
    target.tags = [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
  }

  createMeal(input: MealInput): Meal {
    this.validateMeal(input);
    const meal: StoredMeal = {
      id: this.nextId("meal"),
      owner_id: this.userId,
      forked_from: null,
      created_at: new Date().toISOString(),
      deleted_at: null,
      name: "",
      description: "",
      visibility: "public",
      prep_time_minutes: null,
      servings: null,
      ingredients: [],
      steps: [],
      tags: [],
    };
    this.applyMeal(meal, input);
    this.state.meals.push(meal);
    this.save();
    return this.publicMeal(meal);
  }

  updateMeal(id: string, input: MealInput): Meal {
    this.validateMeal(input);
    const meal = this.liveMeals().find((m) => m.id === id);
    if (!meal) throw notFound("meal");
    this.applyMeal(meal, input);
    this.save();
    return this.publicMeal(meal);
  }

  getMealUsage(id: string) {
    if (!this.liveMeals().some((m) => m.id === id)) throw notFound("meal");
    return { scheduled_count: this.state.schedule.filter((s) => s.meal_id === id).length };
  }

  // Soft delete. Its scheduled rows stay stored but are no longer returned.
  deleteMeal(id: string) {
    const meal = this.liveMeals().find((m) => m.id === id);
    if (!meal) throw notFound("meal");
    meal.deleted_at = new Date().toISOString();
    this.save();
  }

  // ---- slots ----------------------------------------------------------------

  private orderedSlots() {
    return [...this.state.slots].sort((a, b) => a.position - b.position);
  }

  private renumberSlots(ordered: Slot[]) {
    ordered.forEach((s, i) => {
      s.position = i + 1;
    });
    this.state.slots = ordered;
  }

  listSlots(): Slot[] {
    return clone(this.orderedSlots());
  }

  private checkSlotName(name: string, exceptId?: string) {
    const trimmed = name.trim();
    if (!trimmed) throw bad("Give the slot a name.");
    if (this.state.slots.some((s) => s.id !== exceptId && s.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new ApiError(409, `You already have a slot called "${trimmed}". Pick a different name.`);
    }
    return trimmed;
  }

  createSlot(name: string): Slot {
    const trimmed = this.checkSlotName(name);
    const slot: Slot = { id: this.nextId("slot"), user_id: this.userId, name: trimmed, position: this.state.slots.length + 1 };
    this.state.slots.push(slot);
    this.save();
    return clone(slot);
  }

  renameSlot(id: string, name: string): Slot {
    const slot = this.state.slots.find((s) => s.id === id);
    if (!slot) throw notFound("slot");
    slot.name = this.checkSlotName(name, id);
    this.save();
    return clone(slot);
  }

  // `ids` is the full new order.
  reorderSlots(ids: string[]): Slot[] {
    const current = this.orderedSlots();
    if (ids.length !== current.length || new Set(ids).size !== ids.length || !current.every((s) => ids.includes(s.id))) {
      throw bad("Your slots changed in another tab. Refresh the page and try again.");
    }
    this.renumberSlots(ids.map((id) => current.find((s) => s.id === id)!));
    this.save();
    return this.listSlots();
  }

  getSlotUsage(id: string) {
    if (!this.state.slots.some((s) => s.id === id)) throw notFound("slot");
    const rows = this.visibleSchedule().filter((s) => s.slot_id === id);
    return { scheduled_count: rows.length };
  }

  // Meals scheduled in the slot leave the calendar; the meals stay in the library.
  deleteSlot(id: string) {
    if (!this.state.slots.some((s) => s.id === id)) throw notFound("slot");
    this.state.schedule = this.state.schedule.filter((s) => s.slot_id !== id);
    this.renumberSlots(this.orderedSlots().filter((s) => s.id !== id));
    this.save();
  }

  // ---- schedule -------------------------------------------------------------

  private visibleSchedule() {
    const live = new Set(this.liveMeals().map((m) => m.id));
    const slotIds = new Set(this.state.slots.map((s) => s.id));
    return this.state.schedule.filter((s) => live.has(s.meal_id) && slotIds.has(s.slot_id));
  }

  // One request for a whole date range, ordered by date, slot position, position.
  getSchedule(from: string, to: string): ScheduledMeal[] {
    if (!isDay(from) || !isDay(to) || to < from) throw bad("That date range isn't valid. Pick a start date on or before the end date.");
    const slotPos = new Map(this.state.slots.map((s) => [s.id, s.position]));
    return clone(
      this.visibleSchedule()
        .filter((s) => s.date >= from && s.date <= to)
        .sort((a, b) => a.date.localeCompare(b.date) || slotPos.get(a.slot_id)! - slotPos.get(b.slot_id)! || a.position - b.position),
    );
  }

  private cell(date: string, slotId: string) {
    return this.state.schedule.filter((s) => s.date === date && s.slot_id === slotId).sort((a, b) => a.position - b.position);
  }

  private requireTarget(date: string, slotId: string) {
    if (!isDay(date)) throw bad("That date isn't valid.");
    if (!this.state.slots.some((s) => s.id === slotId)) throw notFound("slot");
  }

  private setCell(date: string, slotId: string, ordered: ScheduledMeal[]) {
    ordered.forEach((s, i) => {
      s.date = date;
      s.slot_id = slotId;
      s.position = i + 1;
    });
    this.state.schedule = [...this.state.schedule.filter((s) => !(s.date === date && s.slot_id === slotId)), ...ordered];
  }

  // Adds a meal to a slot on a day. `index` is the 0-based place in the slot; omitted = end.
  addScheduledMeal(date: string, slotId: string, mealId: string, index?: number): ScheduledMeal {
    this.requireTarget(date, slotId);
    if (!this.liveMeals().some((m) => m.id === mealId)) throw notFound("meal");
    const cell = this.cell(date, slotId);
    const row: ScheduledMeal = { date, slot_id: slotId, meal_id: mealId, position: 0 };
    cell.splice(index === undefined ? cell.length : Math.max(0, Math.min(index, cell.length)), 0, row);
    this.setCell(date, slotId, cell);
    this.save();
    return clone(row);
  }

  private takeRow(key: ScheduleKey) {
    const row = this.cell(key.date, key.slot_id).find((s) => s.position === key.position);
    if (!row) throw notFound("planned meal");
    return row;
  }

  // Moves a row to another day/slot or reorders it inside its own slot.
  moveScheduledMeal(from: ScheduleKey, to: { date: string; slot_id: string; index?: number }) {
    this.requireTarget(to.date, to.slot_id);
    const row = this.takeRow(from);
    const sameCell = from.date === to.date && from.slot_id === to.slot_id;
    const source = this.cell(from.date, from.slot_id).filter((s) => s !== row);
    const dest = sameCell ? source : this.cell(to.date, to.slot_id);
    dest.splice(to.index === undefined ? dest.length : Math.max(0, Math.min(to.index, dest.length)), 0, row);
    if (!sameCell) this.setCell(from.date, from.slot_id, source);
    this.setCell(to.date, to.slot_id, dest);
    this.save();
  }

  removeScheduledMeal(key: ScheduleKey) {
    const row = this.takeRow(key);
    this.setCell(key.date, key.slot_id, this.cell(key.date, key.slot_id).filter((s) => s !== row));
    this.save();
  }

  // ---- shopping lists -------------------------------------------------------

  private liveLists() {
    return this.state.lists.filter((l) => !l.deleted_at);
  }

  private publicList(l: StoredList): ShoppingList {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { deleted_at, ...rest } = l;
    return clone(rest);
  }

  private liveItems(listId: string) {
    return this.state.items.filter((i) => i.list_id === listId && !i.deleted_at).sort((a, b) => a.position - b.position);
  }

  private publicItem(i: StoredItem): ShoppingListItem {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { deleted_at, ...rest } = i;
    return clone(rest);
  }

  listShoppingLists(includeArchived = false): ShoppingList[] {
    return this.liveLists()
      .filter((l) => includeArchived || !l.archived)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((l) => this.publicList(l));
  }

  // A generated list is a frozen copy of the ingredients scheduled in the range.
  generateShoppingList(start: string, end: string, name?: string): ShoppingListDetail {
    if (!isDay(start) || !isDay(end)) throw bad("Pick a start and end date for the list.");
    if (end < start) throw bad("The end date must be on or after the start date. Adjust the range and try again.");
    const days = daysBetweenInclusive(start, end);
    if (days > MAX_LIST_RANGE_DAYS) {
      throw new ApiError(422, `A shopping list can cover at most ${MAX_LIST_RANGE_DAYS} days, and that range is ${days}. Pick a shorter range and try again.`);
    }
    if (this.liveLists().filter((l) => !l.archived).length >= MAX_ACTIVE_LISTS) {
      throw new ApiError(409, `You already have ${MAX_ACTIVE_LISTS} active shopping lists. Archive one you're done with, then generate this list again.`);
    }

    const totals = new Map<string, { name: string; amount: number; unit: string }>();
    const mealsById = new Map(this.liveMeals().map((m) => [m.id, m]));
    for (const row of this.getSchedule(start, end)) {
      for (const ing of mealsById.get(row.meal_id)?.ingredients ?? []) {
        const key = aggregationKey(ing.name, ing.unit);
        const existing = totals.get(key);
        if (existing) existing.amount += ing.amount;
        else totals.set(key, { name: ing.name.trim(), amount: ing.amount, unit: ing.unit.trim() });
      }
    }

    const list: StoredList = {
      id: this.nextId("list"),
      name: name?.trim() || `Shopping ${start} to ${end}`,
      start_date: start,
      end_date: end,
      archived: false,
      created_at: new Date().toISOString(),
      deleted_at: null,
    };
    this.state.lists.push(list);
    [...totals.values()].forEach((t, i) => {
      this.state.items.push({ id: this.nextId("item"), list_id: list.id, position: i + 1, ...t, checked: false, is_manual: false, deleted_at: null });
    });
    this.save();
    return this.getShoppingList(list.id);
  }

  getShoppingList(id: string): ShoppingListDetail {
    const list = this.liveLists().find((l) => l.id === id);
    if (!list) throw notFound("shopping list");
    return { list: this.publicList(list), items: this.liveItems(id).map((i) => this.publicItem(i)) };
  }

  archiveShoppingList(id: string) {
    const list = this.liveLists().find((l) => l.id === id);
    if (!list) throw notFound("shopping list");
    list.archived = true;
    this.save();
  }

  private requireListItem(listId: string, itemId: string) {
    if (!this.liveLists().some((l) => l.id === listId)) throw notFound("shopping list");
    const item = this.liveItems(listId).find((i) => i.id === itemId);
    if (!item) throw notFound("item");
    return item;
  }

  setItemChecked(listId: string, itemId: string, checked: boolean) {
    this.requireListItem(listId, itemId).checked = checked;
    this.save();
  }

  addManualItem(listId: string, input: { name: string; amount: number; unit: string }): ShoppingListItem {
    const list = this.liveLists().find((l) => l.id === listId);
    if (!list) throw notFound("shopping list");
    if (!input.name.trim()) throw bad("Give the item a name.");
    if (!Number.isFinite(input.amount) || input.amount < 0) throw bad("The amount must be zero or more.");
    const item: StoredItem = {
      id: this.nextId("item"),
      list_id: listId,
      position: this.liveItems(listId).length + 1,
      name: input.name.trim(),
      amount: input.amount,
      unit: input.unit.trim(),
      checked: false,
      is_manual: true,
      deleted_at: null,
    };
    this.state.items.push(item);
    this.save();
    return this.publicItem(item);
  }

  deleteItem(listId: string, itemId: string) {
    this.requireListItem(listId, itemId).deleted_at = new Date().toISOString();
    this.save();
  }
}

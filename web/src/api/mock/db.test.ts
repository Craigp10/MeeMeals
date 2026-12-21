import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../client";
import { MockDb } from "./db";
import type { MealInput } from "../types";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

const meal = (name: string, ingredients: MealInput["ingredients"] = []): MealInput => ({
  name, description: "", visibility: "public", prep_time_minutes: null, servings: null, ingredients, steps: [], tags: [],
});

let storage: ReturnType<typeof memory>;
let db: MockDb;
beforeEach(() => {
  storage = memory();
  db = new MockDb(storage);
});

const expectApiError = (fn: () => unknown, status: number, text: RegExp) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(status);
    expect((e as ApiError).message).toMatch(text);
    return;
  }
  throw new Error("expected an ApiError");
};

describe("soft delete", () => {
  it("never returns a deleted meal, nor its scheduled rows, nor a list of it", () => {
    const slot = db.createSlot("A");
    const m = db.createMeal(meal("Soup"));
    db.addScheduledMeal("2026-12-21", slot.id, m.id);
    expect(db.getSchedule("2026-12-21", "2026-12-21")).toHaveLength(1);
    db.deleteMeal(m.id);
    expect(db.listMeals().some((x) => x.id === m.id)).toBe(false);
    expect(db.getSchedule("2026-12-21", "2026-12-21")).toHaveLength(0);
    expectApiError(() => db.updateMeal(m.id, meal("Soup 2")), 404, /no longer exists/);
  });

  it("does not return deleted shopping list items", () => {
    const list = db.generateShoppingList("2026-12-21", "2026-12-21").list;
    const item = db.addManualItem(list.id, { name: "Salt", amount: 1, unit: "kg" });
    db.deleteItem(list.id, item.id);
    expect(db.getShoppingList(list.id).items).toHaveLength(0);
  });
});

describe("slots", () => {
  it("keeps positions contiguous from 1 through create, reorder and delete", () => {
    const [a, b, c] = ["A", "B", "C"].map((n) => db.createSlot(n));
    expect(db.listSlots().map((s) => s.position)).toEqual([1, 2, 3]);
    db.reorderSlots([c.id, a.id, b.id]);
    expect(db.listSlots().map((s) => [s.name, s.position])).toEqual([["C", 1], ["A", 2], ["B", 3]]);
    db.deleteSlot(a.id);
    expect(db.listSlots().map((s) => [s.name, s.position])).toEqual([["C", 1], ["B", 2]]);
  });

  it("rejects a reorder that doesn't list exactly the user's slots, and duplicate names", () => {
    const a = db.createSlot("A");
    db.createSlot("B");
    expectApiError(() => db.reorderSlots([a.id]), 400, /changed/);
    expectApiError(() => db.createSlot("a"), 409, /already have a slot/);
  });

  it("deleting a slot removes its calendar entries but keeps the meals", () => {
    const slot = db.createSlot("A");
    const m = db.createMeal(meal("Soup"));
    db.addScheduledMeal("2026-12-21", slot.id, m.id);
    expect(db.getSlotUsage(slot.id).scheduled_count).toBe(1);
    db.deleteSlot(slot.id);
    expect(db.getSchedule("2026-12-21", "2026-12-21")).toEqual([]);
    expect(db.listMeals().some((x) => x.id === m.id)).toBe(true);
  });
});

describe("schedule", () => {
  const setup = () => {
    const [s1, s2] = [db.createSlot("A"), db.createSlot("B")];
    const [m1, m2, m3] = ["One", "Two", "Three"].map((n) => db.createMeal(meal(n)));
    return { s1, s2, m1, m2, m3 };
  };
  const order = (date: string, slot: string) => db.getSchedule(date, date).filter((r) => r.slot_id === slot).map((r) => r.meal_id);

  it("holds several meals per slot in order, with an optional insert index", () => {
    const { s1, m1, m2, m3 } = setup();
    db.addScheduledMeal("2026-12-21", s1.id, m1.id);
    db.addScheduledMeal("2026-12-21", s1.id, m2.id);
    db.addScheduledMeal("2026-12-21", s1.id, m3.id, 0);
    expect(order("2026-12-21", s1.id)).toEqual([m3.id, m1.id, m2.id]);
    expect(db.getSchedule("2026-12-21", "2026-12-21").map((r) => r.position)).toEqual([1, 2, 3]);
  });

  it("reorders inside a slot and moves between days and slots, keeping positions contiguous", () => {
    const { s1, s2, m1, m2 } = setup();
    db.addScheduledMeal("2026-12-21", s1.id, m1.id);
    db.addScheduledMeal("2026-12-21", s1.id, m2.id);
    db.moveScheduledMeal({ date: "2026-12-21", slot_id: s1.id, position: 1 }, { date: "2026-12-21", slot_id: s1.id, index: 1 });
    expect(order("2026-12-21", s1.id)).toEqual([m2.id, m1.id]);
    db.moveScheduledMeal({ date: "2026-12-21", slot_id: s1.id, position: 1 }, { date: "2026-12-22", slot_id: s2.id });
    expect(order("2026-12-21", s1.id)).toEqual([m1.id]);
    expect(db.getSchedule("2026-12-21", "2026-12-21")[0].position).toBe(1);
    expect(order("2026-12-22", s2.id)).toEqual([m2.id]);
  });

  it("returns a whole range in one call, ordered by date then slot position", () => {
    const { s1, s2, m1 } = setup();
    db.addScheduledMeal("2026-12-22", s1.id, m1.id);
    db.addScheduledMeal("2026-12-21", s2.id, m1.id);
    db.addScheduledMeal("2026-12-21", s1.id, m1.id);
    expect(db.getSchedule("2026-12-21", "2026-12-27").map((r) => [r.date, r.slot_id])).toEqual([
      ["2026-12-21", s1.id], ["2026-12-21", s2.id], ["2026-12-22", s1.id],
    ]);
  });
});

describe("shopping lists", () => {
  it("aggregates by case-folded, trimmed name and the same unit; different units stay separate", () => {
    const slot = db.createSlot("A");
    const a = db.createMeal(meal("A", [{ name: "Onion", amount: 1, unit: "piece" }, { name: "Milk", amount: 1, unit: "cup" }]));
    const b = db.createMeal(meal("B", [{ name: " onion ", amount: 2, unit: "Piece" }, { name: "Milk", amount: 1, unit: "l" }]));
    db.addScheduledMeal("2026-12-21", slot.id, a.id);
    db.addScheduledMeal("2026-12-22", slot.id, b.id);
    const { items } = db.generateShoppingList("2026-12-21", "2026-12-27");
    const find = (n: string, u: string) => items.find((i) => i.name.toLowerCase() === n && i.unit.toLowerCase() === u);
    expect(find("onion", "piece")?.amount).toBe(3);
    expect(find("milk", "cup")?.amount).toBe(1);
    expect(find("milk", "l")?.amount).toBe(1);
    expect(items).toHaveLength(3);
  });

  it("is a frozen copy: later schedule changes don't alter it", () => {
    const slot = db.createSlot("A");
    const m = db.createMeal(meal("A", [{ name: "Onion", amount: 1, unit: "" }]));
    db.addScheduledMeal("2026-12-21", slot.id, m.id);
    const { list } = db.generateShoppingList("2026-12-21", "2026-12-21");
    db.removeScheduledMeal({ date: "2026-12-21", slot_id: slot.id, position: 1 });
    expect(db.getShoppingList(list.id).items).toHaveLength(1);
  });

  it("allows a 14-day range and refuses 15 with a plain message, creating nothing", () => {
    expect(db.generateShoppingList("2026-12-01", "2026-12-14").list.id).toBeTruthy();
    const before = db.listShoppingLists().length;
    expectApiError(() => db.generateShoppingList("2026-12-01", "2026-12-15"), 422, /at most 14 days.*shorter range/);
    expect(db.listShoppingLists()).toHaveLength(before);
  });

  it("refuses a 6th active list instead of evicting, and archiving frees a place", () => {
    const ids = Array.from({ length: 5 }, () => db.generateShoppingList("2026-12-21", "2026-12-21").list.id);
    expectApiError(() => db.generateShoppingList("2026-12-21", "2026-12-21"), 409, /5 active.*Archive one/);
    expect(db.listShoppingLists()).toHaveLength(5);
    db.archiveShoppingList(ids[0]);
    expect(db.generateShoppingList("2026-12-21", "2026-12-21").list.archived).toBe(false);
    expect(db.listShoppingLists(true)).toHaveLength(6);
  });

  it("checks items off and keeps manual items", () => {
    const { list } = db.generateShoppingList("2026-12-21", "2026-12-21");
    const item = db.addManualItem(list.id, { name: "Salt", amount: 1, unit: "kg" });
    db.setItemChecked(list.id, item.id, true);
    const got = db.getShoppingList(list.id).items.find((i) => i.id === item.id)!;
    expect(got).toMatchObject({ checked: true, is_manual: true });
  });
});

describe("persistence and errors", () => {
  it("a new instance on the same storage sees the same state", () => {
    const slot = db.createSlot("A");
    const m = db.createMeal(meal("Soup"));
    db.addScheduledMeal("2026-12-21", slot.id, m.id);
    const again = new MockDb(storage);
    expect(again.listSlots()).toHaveLength(1);
    expect(again.getSchedule("2026-12-21", "2026-12-21")).toHaveLength(1);
  });

  it("messages never contain SQL or stack text", () => {
    try {
      db.generateShoppingList("nope", "nope");
    } catch (e) {
      expect((e as Error).message).not.toMatch(/SELECT|pq:|at \w+ \(/);
    }
  });
});

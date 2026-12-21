import { describe, expect, it } from "vitest";
import { filterMeals } from "./meals";
import type { Meal } from "../api";

const m = (name: string, tags: string[], ings: string[]): Meal => ({
  id: name, owner_id: "u", name, description: "", visibility: "public", forked_from: null, prep_time_minutes: null, servings: null,
  ingredients: ings.map((n, i) => ({ position: i + 1, name: n, amount: 1, unit: "" })), steps: [], tags, created_at: "",
});
const meals = [m("Soup", ["quick"], ["Carrot"]), m("Pasta", ["dinner"], ["Tomato"])];

describe("filterMeals", () => {
  it("searches name, tags and ingredients, case-insensitively", () => {
    expect(filterMeals(meals, "soup", null).map((x) => x.name)).toEqual(["Soup"]);
    expect(filterMeals(meals, "DINNER", null).map((x) => x.name)).toEqual(["Pasta"]);
    expect(filterMeals(meals, "tomato", null).map((x) => x.name)).toEqual(["Pasta"]);
  });
  it("combines search with the tag filter", () => {
    expect(filterMeals(meals, "", "quick").map((x) => x.name)).toEqual(["Soup"]);
    expect(filterMeals(meals, "pasta", "quick")).toEqual([]);
  });
});

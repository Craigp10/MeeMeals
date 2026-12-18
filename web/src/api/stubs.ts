// Stubbed data so the carried-over screens render before the Go API has meals,
// slots and calendar endpoints. Each stub is replaced when #40 (meals) and
// #41 (slots and calendar) wire the screens to real endpoints.
export type Slot = { id: string; name: string; position: number };

export type StubMeal = {
  _id: string;
  display_name: string;
  description: string;
  category: string; // a slot id
  ingredients: string[];
  instructions: string[];
  tags: string[];
  date_created: string;
  isActive: boolean;
};

export const STUB_USER = { id: "dev-user", username: "dev", email: "" };

export const STUB_SLOTS: Slot[] = [
  { id: "slot-1", name: "Breakfast", position: 1 },
  { id: "slot-2", name: "Lunch", position: 2 },
  { id: "slot-3", name: "Dinner", position: 3 },
  { id: "slot-4", name: "Snack", position: 4 },
];

let meals: StubMeal[] = [
  {
    _id: "meal-1",
    display_name: "Overnight oats",
    description: "Oats, milk and berries.",
    category: "slot-1",
    ingredients: ["oats", "milk", "berries"],
    instructions: ["Combine and chill overnight."],
    tags: ["quick"],
    date_created: "2026-01-01",
    isActive: true,
  },
  {
    _id: "meal-2",
    display_name: "Chicken salad",
    description: "Simple lunch salad.",
    category: "slot-2",
    ingredients: ["chicken", "lettuce"],
    instructions: ["Mix everything."],
    tags: [],
    date_created: "2026-01-01",
    isActive: true,
  },
];
// schedule[date] = { [slotId]: mealId }
const schedule: Record<string, Record<string, string>> = {};

export const stubStore = {
  meals: () => meals,
  setMeals: (next: StubMeal[]) => {
    meals = next;
  },
  schedule,
};

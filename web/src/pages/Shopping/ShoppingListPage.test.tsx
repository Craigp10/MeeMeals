import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import * as api from "../../api";
import ShoppingListPage from "./ShoppingListPage";
import { renderApp, resetMock } from "../../test/utils";

beforeEach(resetMock);

describe("shopping list check-off", () => {
  it("checks an item off and the change is still there after the list is re-read", async () => {
    const slot = (await api.createSlot("A")).data;
    const meal = (await api.listMeals()).data[0];
    await api.addScheduledMeal("2026-12-21", slot.id, meal.id);
    const { list } = (await api.generateShoppingList("2026-12-21", "2026-12-21")).data;

    renderApp(<Routes><Route path="/shopping/:id" element={<ShoppingListPage />} /></Routes>, `/shopping/${list.id}`);
    const box = await screen.findByRole("checkbox", { name: /oats/i });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /oats/i })).toBeChecked());

    api.resetMockDb(); // drop the cached db so the next read comes from storage, as after a reload
    const reread = (await api.getShoppingList(list.id)).data;
    expect(reread.items.find((i) => /oats/i.test(i.name))?.checked).toBe(true);
  });

  it("adds and deletes a manual item", async () => {
    const { list } = (await api.generateShoppingList("2026-12-21", "2026-12-21")).data;
    renderApp(<Routes><Route path="/shopping/:id" element={<ShoppingListPage />} /></Routes>, `/shopping/${list.id}`);
    fireEvent.change(await screen.findByLabelText("Item name"), { target: { value: "Salt" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Salt")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete Salt" }));
    await waitFor(() => expect(screen.queryByText("Salt")).not.toBeInTheDocument());
  });
});

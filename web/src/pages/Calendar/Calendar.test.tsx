import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import dayjs from "dayjs";
import * as api from "../../api";
import Calendar from "./Calendar";
import Slots from "../Slots/Slots";
import { renderApp, resetMock } from "../../test/utils";
import { ISO } from "../../lib/dates";

beforeEach(resetMock);
const today = dayjs().format(ISO);

describe("calendar", () => {
  it("holds two meals in one slot and moves one to another day", async () => {
    const slot = (await api.createSlot("Brunch")).data;
    const [m1, m2] = (await api.listMeals()).data;
    renderApp(<Calendar />);

    const cell = () => screen.getByTestId(`cell-${today}-${slot.id}`);
    const add = async (mealId: string) => {
      const select = await within(await screen.findByTestId(`cell-${today}-${slot.id}`)).findByLabelText(/Add a meal to/);
      fireEvent.change(select, { target: { value: mealId } });
    };
    await add(m1.id);
    await waitFor(() => expect(within(cell()).getByTitle(m1.name)).toBeInTheDocument());
    await add(m2.id);
    await waitFor(() => expect(within(cell()).getAllByRole("listitem")).toHaveLength(2));
    expect(within(cell()).getAllByRole("listitem")[0]).toHaveTextContent(m1.name);
    expect(within(cell()).getAllByRole("listitem")[1]).toHaveTextContent(m2.name);

    // click-to-place: pick up the first meal, place it on the same slot tomorrow
    fireEvent.click(within(cell()).getByLabelText(/to another day or slot/, { selector: `[aria-label*="${m1.name}"]` }));
    const tomorrow = (dayjs().day() === 6 ? dayjs().subtract(1, "day") : dayjs().add(1, "day")).format(ISO); // another day in the same week
    {
      fireEvent.click(await screen.findByLabelText(new RegExp(`Place here: Brunch on ${dayjs(tomorrow).format("MMM D")}`)));
      await waitFor(() => expect(within(screen.getByTestId(`cell-${tomorrow}-${slot.id}`)).getByTitle(m1.name)).toBeInTheDocument());
      expect(within(cell()).queryByTitle(m1.name)).not.toBeInTheDocument();
    }
  });

  it("asks you to set up slots when there are none", async () => {
    renderApp(<Calendar />);
    expect(await screen.findByText(/Set up your slots first/)).toBeInTheDocument();
  });
});

describe("slots", () => {
  it("warns what happens to scheduled meals before deleting a slot, and keeps the meal", async () => {
    const slot = (await api.createSlot("Late")).data;
    const meal = (await api.listMeals()).data[0];
    await api.addScheduledMeal(today, slot.id, meal.id);
    renderApp(<Slots />);

    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText(/1 planned meal is scheduled in this slot.*removes that entry.*meals themselves stay/s)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete slot" }));
    await waitFor(() => expect(screen.queryByText("Late")).not.toBeInTheDocument());
    expect((await api.listMeals()).data.some((m) => m.id === meal.id)).toBe(true);
  });
});

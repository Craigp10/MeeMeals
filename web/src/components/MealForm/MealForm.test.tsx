import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MealForm } from "./MealForm";

const click = (el: HTMLElement) => fireEvent.click(el);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

describe("MealForm", () => {
  it("refuses to save without a name and says what to do", () => {
    const onSubmit = vi.fn();
    render(<MealForm onSubmit={onSubmit} onCancel={() => {}} />);
    click(screen.getByRole("button", { name: "Create meal" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/name/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits measured ingredients and steps in the order they were arranged; defaults to public", () => {
    const onSubmit = vi.fn();
    render(<MealForm onSubmit={onSubmit} onCancel={() => {}} />);
    type(screen.getByLabelText("Name"), "Pancakes");
    click(screen.getByRole("button", { name: "+ Add ingredient" }));
    type(screen.getByLabelText("Ingredient 1 name"), "Flour");
    type(screen.getByLabelText("Ingredient 1 amount"), "2");
    type(screen.getByLabelText("Ingredient 1 unit"), "cup");
    click(screen.getByRole("button", { name: "+ Add ingredient" }));
    type(screen.getByLabelText("Ingredient 2 name"), "Egg");
    click(screen.getByRole("button", { name: "Move ingredient 2 up" }));
    click(screen.getByRole("button", { name: "+ Add step" }));
    type(screen.getByLabelText("Step 1"), "Mix");
    type(screen.getByLabelText("Tags"), "breakfast");
    fireEvent.keyDown(screen.getByLabelText("Tags"), { key: "Enter" });
    click(screen.getByRole("button", { name: "Create meal" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Pancakes",
        visibility: "public",
        ingredients: [
          { name: "Egg", amount: 0, unit: "" },
          { name: "Flour", amount: 2, unit: "cup" },
        ],
        steps: ["Mix"],
        tags: ["breakfast"],
      }),
    );
  });
});

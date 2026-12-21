import { useRef, useState, type FormEvent } from "react";
import type { Meal, MealInput, Visibility } from "../../api/types";
import { moveItem } from "../../lib/array";
import "./MealForm.scss";

type IngredientRow = { key: number; name: string; amount: string; unit: string };
type StepRow = { key: number; body: string };

type Props = {
  meal?: Meal;
  busy?: boolean;
  onSubmit: (input: MealInput) => void;
  onCancel: () => void;
};

// Create / edit form. Ingredient and step rows can be added, removed and
// reordered with buttons, so it works the same on a phone as on a desktop.
export const MealForm = ({ meal, busy, onSubmit, onCancel }: Props) => {
  const nextKey = useRef(1000);
  const key = () => (nextKey.current += 1);

  const [name, setName] = useState(meal?.name ?? "");
  const [description, setDescription] = useState(meal?.description ?? "");
  const [prep, setPrep] = useState(meal?.prep_time_minutes?.toString() ?? "");
  const [servings, setServings] = useState(meal?.servings?.toString() ?? "");
  const [visibility, setVisibility] = useState<Visibility>(meal?.visibility ?? "public");
  const [tags, setTags] = useState<string[]>(meal?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [ingredients, setIngredients] = useState<IngredientRow[]>(
    (meal?.ingredients ?? []).map((i) => ({ key: key(), name: i.name, amount: String(i.amount), unit: i.unit })),
  );
  const [steps, setSteps] = useState<StepRow[]>((meal?.steps ?? []).map((s) => ({ key: key(), body: s.body })));
  const [error, setError] = useState("");

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagDraft("");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Give the meal a name before saving.");
    const rows = ingredients.filter((i) => i.name.trim() || i.amount.trim() || i.unit.trim());
    if (rows.some((i) => !i.name.trim())) return setError("Every ingredient needs a name. Fill it in or remove the row.");
    const parsed = rows.map((i) => ({ name: i.name.trim(), amount: i.amount.trim() === "" ? 0 : Number(i.amount), unit: i.unit.trim() }));
    if (parsed.some((i) => !Number.isFinite(i.amount) || i.amount < 0)) return setError("Ingredient amounts must be numbers, zero or more.");
    const toNumber = (v: string) => (v.trim() === "" ? null : Number(v));
    const prepN = toNumber(prep);
    const servN = toNumber(servings);
    if ([prepN, servN].some((n) => n !== null && (!Number.isFinite(n) || n < 0))) return setError("Prep time and servings must be numbers, zero or more.");
    setError("");
    const draft = tagDraft.trim().toLowerCase();
    onSubmit({
      name: name.trim(),
      description,
      visibility,
      prep_time_minutes: prepN,
      servings: servN,
      ingredients: parsed,
      steps: steps.map((s) => s.body).filter((b) => b.trim()),
      tags: draft && !tags.includes(draft) ? [...tags, draft] : tags,
    });
  };

  return (
    <form className="meal-form" onSubmit={submit} noValidate>
      <label className="meal-form__field">
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="meal-form__field">
        Description
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
      </label>
      <div className="meal-form__pair">
        <label className="meal-form__field">
          Prep time (minutes)
          <input inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value)} />
        </label>
        <label className="meal-form__field">
          Servings
          <input inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} />
        </label>
      </div>

      <fieldset className="meal-form__group">
        <legend>Ingredients</legend>
        {ingredients.map((row, idx) => (
          <div className="meal-form__row" key={row.key}>
            <input
              className="meal-form__amount"
              aria-label={`Ingredient ${idx + 1} amount`}
              placeholder="Amt"
              inputMode="decimal"
              value={row.amount}
              onChange={(e) => setIngredients(ingredients.map((r) => (r.key === row.key ? { ...r, amount: e.target.value } : r)))}
            />
            <input
              className="meal-form__unit"
              aria-label={`Ingredient ${idx + 1} unit`}
              placeholder="Unit"
              value={row.unit}
              onChange={(e) => setIngredients(ingredients.map((r) => (r.key === row.key ? { ...r, unit: e.target.value } : r)))}
            />
            <input
              className="meal-form__grow"
              aria-label={`Ingredient ${idx + 1} name`}
              placeholder="Ingredient"
              value={row.name}
              onChange={(e) => setIngredients(ingredients.map((r) => (r.key === row.key ? { ...r, name: e.target.value } : r)))}
            />
            <RowButtons
              label={`ingredient ${idx + 1}`}
              onUp={() => setIngredients(moveItem(ingredients, idx, idx - 1))}
              onDown={() => setIngredients(moveItem(ingredients, idx, idx + 1))}
              onRemove={() => setIngredients(ingredients.filter((r) => r.key !== row.key))}
            />
          </div>
        ))}
        <button type="button" className="btn btn--small" onClick={() => setIngredients([...ingredients, { key: key(), name: "", amount: "", unit: "" }])}>
          + Add ingredient
        </button>
      </fieldset>

      <fieldset className="meal-form__group">
        <legend>Steps</legend>
        {steps.map((row, idx) => (
          <div className="meal-form__row" key={row.key}>
            <span className="meal-form__num">{idx + 1}.</span>
            <input
              className="meal-form__grow"
              aria-label={`Step ${idx + 1}`}
              value={row.body}
              onChange={(e) => setSteps(steps.map((r) => (r.key === row.key ? { ...r, body: e.target.value } : r)))}
            />
            <RowButtons
              label={`step ${idx + 1}`}
              onUp={() => setSteps(moveItem(steps, idx, idx - 1))}
              onDown={() => setSteps(moveItem(steps, idx, idx + 1))}
              onRemove={() => setSteps(steps.filter((r) => r.key !== row.key))}
            />
          </div>
        ))}
        <button type="button" className="btn btn--small" onClick={() => setSteps([...steps, { key: key(), body: "" }])}>
          + Add step
        </button>
      </fieldset>

      <div className="meal-form__field">
        <label htmlFor="meal-tag-input">Tags</label>
        <div className="meal-form__tags">
          {tags.map((t) => (
            <span className="tag" key={t}>
              {t}
              <button type="button" aria-label={`Remove tag ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="meal-form__row">
          <input
            id="meal-tag-input"
            className="meal-form__grow"
            value={tagDraft}
            placeholder="Type a tag, press Enter"
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTag();
              }
            }}
          />
          <button type="button" className="btn btn--small" onClick={addTag}>
            Add tag
          </button>
        </div>
      </div>

      <label className="meal-form__check">
        <input type="checkbox" checked={visibility === "public"} onChange={(e) => setVisibility(e.target.checked ? "public" : "private")} />
        Public — anyone can find this meal. Untick to keep it private to you.
      </label>

      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="dialog__actions">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? "Saving…" : meal ? "Save changes" : "Create meal"}
        </button>
      </div>
    </form>
  );
};

const RowButtons = ({ label, onUp, onDown, onRemove }: { label: string; onUp: () => void; onDown: () => void; onRemove: () => void }) => (
  <span className="meal-form__rowbtns">
    <button type="button" className="btn btn--small" aria-label={`Move ${label} up`} onClick={onUp}>
      ↑
    </button>
    <button type="button" className="btn btn--small" aria-label={`Move ${label} down`} onClick={onDown}>
      ↓
    </button>
    <button type="button" className="btn btn--small" aria-label={`Remove ${label}`} onClick={onRemove}>
      ✕
    </button>
  </span>
);

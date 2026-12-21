import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as api from "../../api";
import type { Meal, MealInput } from "../../api";
import { useApiMutation } from "../../hooks";
import { MealForm } from "../../components/MealForm/MealForm";
import { Dialog } from "../../components/feedback/Dialog";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { Skeleton } from "../../components/feedback/Skeleton";
import { EmptyState, QueryError } from "../../components/feedback/EmptyState";
import { errorMessage } from "../../components/feedback/errors";
import { allTags, filterMeals, formatAmount } from "../../lib/meals";
import "./Meals.scss";

type Editing = { meal?: Meal } | null;

const Meals = () => {
  const meals = useQuery({ queryKey: ["meals"], queryFn: async () => (await api.listMeals()).data });
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Meal | null>(null);

  const all = useMemo(() => meals.data ?? [], [meals.data]);
  const tags = useMemo(() => allTags(all), [all]);
  const shown = useMemo(() => filterMeals(all, query, tag), [all, query, tag]);

  const save = useApiMutation<MealInput, unknown>({
    mutationFn: (input) => (editing?.meal ? api.updateMeal(editing.meal.id, input) : api.createMeal(input)),
    invalidate: [["meals"], ["schedule"]],
    success: () => (editing?.meal ? "Meal saved." : "Meal created."),
    onSuccess: () => setEditing(null),
  });

  return (
    <div className="meals-page">
      <header className="meals-page__header">
        <h2>Meals</h2>
        <button type="button" className="btn btn--primary" onClick={() => setEditing({})}>
          + New meal
        </button>
      </header>

      <div className="meals-page__filters">
        <input type="search" aria-label="Search meals" placeholder="Search name, tag or ingredient" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="meals-page__tags" role="group" aria-label="Filter by tag">
          {tags.map((t) => (
            <button key={t} type="button" className={`chip${tag === t ? " chip--on" : ""}`} aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {meals.isPending ? (
        <Skeleton rows={4} height={120} />
      ) : meals.isError ? (
        <QueryError message={errorMessage(meals.error)} onRetry={() => meals.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState title="No meals yet">Create your first meal to start planning.</EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState title="No meals match">Try a different search or clear the tag filter.</EmptyState>
      ) : (
        <ul className="meals-grid">
          {shown.map((m) => (
            <li key={m.id} className="meal-card">
              <div className="meal-card__top">
                <h3>{m.name}</h3>
                {m.visibility === "private" ? <span className="meal-card__private">Private</span> : null}
              </div>
              {m.description ? <p className="meal-card__desc">{m.description}</p> : null}
              <p className="meal-card__meta">
                {[m.prep_time_minutes != null ? `${m.prep_time_minutes} min` : "", m.servings != null ? `${m.servings} servings` : ""].filter(Boolean).join(" · ")}
              </p>
              {m.tags.length ? (
                <div className="meal-card__tags">
                  {m.tags.map((t) => (
                    <span key={t} className="chip chip--static">
                      {t}
                    </span>
                  ))}
                </div>
              ) : null}
              <details>
                <summary>Ingredients and steps</summary>
                <ul className="meal-card__list">
                  {m.ingredients.map((i) => (
                    <li key={i.position}>
                      {formatAmount(i.amount, i.unit)} {i.name}
                    </li>
                  ))}
                </ul>
                <ol className="meal-card__list">
                  {m.steps.map((s) => (
                    <li key={s.position}>{s.body}</li>
                  ))}
                </ol>
              </details>
              <div className="meal-card__actions">
                <button type="button" className="btn btn--small" onClick={() => setEditing({ meal: m })}>
                  Edit
                </button>
                <button type="button" className="btn btn--small" onClick={() => setDeleting(m)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <Dialog title={editing.meal ? "Edit meal" : "New meal"} wide onClose={() => setEditing(null)}>
          <MealForm meal={editing.meal} busy={save.isPending} onSubmit={(input) => save.mutate(input)} onCancel={() => setEditing(null)} />
        </Dialog>
      ) : null}

      {deleting ? <DeleteMeal meal={deleting} onClose={() => setDeleting(null)} /> : null}
    </div>
  );
};

const DeleteMeal = ({ meal, onClose }: { meal: Meal; onClose: () => void }) => {
  const usage = useQuery({ queryKey: ["meal-usage", meal.id], queryFn: async () => (await api.getMealUsage(meal.id)).data, gcTime: 0 });
  const del = useApiMutation<void, unknown>({
    mutationFn: () => api.deleteMeal(meal.id),
    invalidate: [["meals"], ["schedule"]],
    success: `"${meal.name}" deleted.`,
    onSuccess: onClose,
  });
  const count = usage.data?.scheduled_count ?? 0;

  return (
    <ConfirmDialog title={`Delete "${meal.name}"?`} confirmLabel="Delete meal" danger busy={del.isPending || usage.isPending} onConfirm={() => del.mutate()} onCancel={onClose}>
      {usage.isError ? (
        <p className="field-error">We couldn't check where this meal is planned. {errorMessage(usage.error)}</p>
      ) : (
        <p>
          {count > 0
            ? `It's planned ${count} time${count === 1 ? "" : "s"} on your calendar, and those will be removed too. Shopping lists you've already made keep their items.`
            : "It isn't planned on your calendar."}{" "}
          This can't be undone from the app.
        </p>
      )}
    </ConfirmDialog>
  );
};

export default Meals;

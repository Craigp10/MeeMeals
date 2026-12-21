import { useMemo, useState, type DragEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import * as api from "../../api";
import type { Meal, ScheduledMeal, Slot } from "../../api";
import { slotAccentClass, useSlots } from "../../slots";
import { useApiMutation } from "../../hooks";
import { daysInRange, ISO, rangeLabel, shiftAnchor, visibleRange, type ViewMode } from "../../lib/dates";
import { Skeleton } from "../../components/feedback/Skeleton";
import { EmptyState, QueryError } from "../../components/feedback/EmptyState";
import { errorMessage } from "../../components/feedback/errors";
import { GenerateListDialog } from "../../components/ShoppingGenerate/GenerateListDialog";
import { Link } from "react-router-dom";
import "./Calendar.scss";

// What is currently "picked up": a library meal to add, or a planned meal to move.
type Held = { kind: "meal"; meal: Meal } | { kind: "row"; row: ScheduledMeal; name: string };
type Target = { date: string; slot_id: string; index?: number };

const DRAG_TYPE = "application/x-meemeals";
const cellKey = (date: string, slotId: string) => `${date}|${slotId}`;

const Calendar = () => {
  const [mode, setMode] = useState<ViewMode>("week");
  const [anchor, setAnchor] = useState(dayjs().format(ISO));
  const [held, setHeld] = useState<Held | null>(null);
  const [search, setSearch] = useState("");
  const [listDialog, setListDialog] = useState(false);

  const { from, to } = visibleRange(mode, anchor);
  const days = useMemo(() => daysInRange(from, to), [from, to]);

  const { slots, isPending: slotsPending, isError: slotsError, error: slotsErr, refetch: refetchSlots } = useSlots();
  const meals = useQuery({ queryKey: ["meals"], queryFn: async () => (await api.listMeals()).data });
  // One request for the whole visible range, whatever the view.
  const schedule = useQuery({ queryKey: ["schedule", from, to], queryFn: async () => (await api.getSchedule(from, to)).data });

  const mealsById = useMemo(() => new Map((meals.data ?? []).map((m) => [m.id, m])), [meals.data]);
  const cells = useMemo(() => {
    const map = new Map<string, ScheduledMeal[]>();
    for (const row of schedule.data ?? []) {
      const k = cellKey(row.date, row.slot_id);
      map.set(k, [...(map.get(k) ?? []), row]);
    }
    return map;
  }, [schedule.data]);

  const add = useApiMutation<{ mealId: string; target: Target }, unknown>({
    mutationFn: ({ mealId, target }) => api.addScheduledMeal(target.date, target.slot_id, mealId, target.index),
    invalidate: [["schedule"], ["slot-usage"], ["meal-usage"]],
    onSuccess: () => setHeld(null),
  });
  const move = useApiMutation<{ row: ScheduledMeal; target: Target }, unknown>({
    mutationFn: ({ row, target }) => api.moveScheduledMeal({ date: row.date, slot_id: row.slot_id, position: row.position }, target),
    invalidate: [["schedule"]],
    onSuccess: () => setHeld(null),
  });
  const remove = useApiMutation<ScheduledMeal, unknown>({
    mutationFn: (row) => api.removeScheduledMeal({ date: row.date, slot_id: row.slot_id, position: row.position }),
    invalidate: [["schedule"], ["slot-usage"], ["meal-usage"]],
    success: "Removed from the calendar.",
  });

  const place = (target: Target) => {
    if (!held) return;
    if (held.kind === "meal") add.mutate({ mealId: held.meal.id, target });
    else move.mutate({ row: held.row, target });
  };

  const onDragStart = (e: DragEvent, payload: { kind: "meal"; mealId: string } | { kind: "row"; row: ScheduledMeal }) => {
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "move";
  };
  const onDrop = (e: DragEvent, target: Target) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (!raw) return;
    e.preventDefault();
    e.stopPropagation();
    const payload = JSON.parse(raw);
    if (payload.kind === "meal") add.mutate({ mealId: payload.mealId, target });
    else move.mutate({ row: payload.row, target });
  };

  const trayMeals = (meals.data ?? []).filter((m) => m.name.toLowerCase().includes(search.trim().toLowerCase()));
  const busy = add.isPending || move.isPending || remove.isPending;

  const cellProps = (date: string, slot: Slot, compact: boolean) => ({
    date,
    slot,
    compact,
    rows: cells.get(cellKey(date, slot.id)) ?? [],
    mealsById,
    meals: meals.data ?? [],
    held,
    busy,
    onPlace: place,
    onDropAt: onDrop,
    onDragRow: (e: DragEvent, row: ScheduledMeal) => onDragStart(e, { kind: "row", row }),
    onPickUp: (row: ScheduledMeal, name: string) => setHeld({ kind: "row", row, name }),
    onAdd: (mealId: string, index?: number) => add.mutate({ mealId, target: { date, slot_id: slot.id, index } }),
    onMoveWithin: (row: ScheduledMeal, index: number) => move.mutate({ row, target: { date: row.date, slot_id: row.slot_id, index } }),
    onRemove: (row: ScheduledMeal) => remove.mutate(row),
  });

  const loading = slotsPending || meals.isPending || schedule.isPending;
  const failed = slotsError ? slotsErr : meals.isError ? meals.error : schedule.isError ? schedule.error : null;

  return (
    <div className="calendar-page">
      <header className="calendar-page__header">
        <div className="calendar-page__views" role="group" aria-label="Calendar view">
          {(["day", "week", "month"] as ViewMode[]).map((m) => (
            <button key={m} type="button" className={`btn btn--small${mode === m ? " btn--primary" : ""}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m[0].toUpperCase() + m.slice(1)}
            </button>
          ))}
        </div>
        <div className="calendar-page__nav">
          <button type="button" className="btn btn--small" aria-label={`Previous ${mode}`} onClick={() => setAnchor(shiftAnchor(mode, anchor, -1))}>
            ‹
          </button>
          <button type="button" className="btn btn--small" onClick={() => setAnchor(dayjs().format(ISO))}>
            Today
          </button>
          <button type="button" className="btn btn--small" aria-label={`Next ${mode}`} onClick={() => setAnchor(shiftAnchor(mode, anchor, 1))}>
            ›
          </button>
          <h2 className="calendar-page__label">{rangeLabel(mode, anchor)}</h2>
        </div>
        <div className="calendar-page__lists">
          <button type="button" className="btn btn--small btn--primary" onClick={() => setListDialog(true)}>
            Shopping list
          </button>
          <Link className="btn btn--small" to="/shopping">
            My lists
          </Link>
        </div>
      </header>

      {held ? (
        <div className="calendar-page__held" role="status">
          <span>
            {held.kind === "meal" ? "Adding" : "Moving"} <strong>{held.kind === "meal" ? held.meal.name : held.name}</strong> — choose “Place here” on a day and slot.
          </span>
          <button type="button" className="btn btn--small" onClick={() => setHeld(null)}>
            Cancel
          </button>
        </div>
      ) : null}

      {loading ? (
        <Skeleton rows={5} height={70} />
      ) : failed ? (
        <QueryError
          message={errorMessage(failed)}
          onRetry={() => {
            refetchSlots();
            meals.refetch();
            schedule.refetch();
          }}
        />
      ) : slots.length === 0 ? (
        <EmptyState title="Set up your slots first">
          The calendar plans meals into your own slots. <Link to="/slots">Add your slots</Link> to get started.
        </EmptyState>
      ) : (
        <div className="calendar-page__body">
          <div className={`calendar-grid calendar-grid--${mode}`}>
            {mode === "day" ? (
              slots.map((slot) => (
                <section key={slot.id} className={`slot-row ${slotAccentClass(slot.position)}`}>
                  <h3>{slot.name}</h3>
                  <SlotCell {...cellProps(days[0], slot, false)} />
                </section>
              ))
            ) : mode === "week" ? (
              days.map((d) => (
                <section key={d} className="day-col">
                  <h3 className={d === dayjs().format(ISO) ? "is-today" : ""}>
                    <button type="button" className="linklike" onClick={() => { setAnchor(d); setMode("day"); }}>
                      {dayjs(d).format("ddd D")}
                    </button>
                  </h3>
                  {slots.map((slot) => (
                    <div key={slot.id} className={`slot-block ${slotAccentClass(slot.position)}`}>
                      <h4>{slot.name}</h4>
                      <SlotCell {...cellProps(d, slot, false)} />
                    </div>
                  ))}
                </section>
              ))
            ) : (
              days.map((d) => (
                <section key={d} className={`month-day${dayjs(d).month() !== dayjs(anchor).month() ? " is-outside" : ""}`}>
                  <h3 className={d === dayjs().format(ISO) ? "is-today" : ""}>
                    <button type="button" className="linklike" aria-label={`Open ${dayjs(d).format("MMMM D")}`} onClick={() => { setAnchor(d); setMode("day"); }}>
                      {dayjs(d).format("D")}
                    </button>
                  </h3>
                  {slots.map((slot) => (
                    <div key={slot.id} className={`slot-block slot-block--compact ${slotAccentClass(slot.position)}`}>
                      <SlotCell {...cellProps(d, slot, true)} />
                    </div>
                  ))}
                </section>
              ))
            )}
          </div>

          <aside className="tray" aria-label="Your meals">
            <h3>Your meals</h3>
            <input type="search" aria-label="Search your meals" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
            {(meals.data ?? []).length === 0 ? (
              <p className="tray__empty">
                No meals yet. <Link to="/meals">Create one</Link>.
              </p>
            ) : (
              <ul>
                {trayMeals.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className={`tray__meal${held?.kind === "meal" && held.meal.id === m.id ? " is-held" : ""}`}
                      draggable
                      aria-pressed={held?.kind === "meal" && held.meal.id === m.id}
                      onDragStart={(e) => onDragStart(e, { kind: "meal", mealId: m.id })}
                      onClick={() => setHeld(held?.kind === "meal" && held.meal.id === m.id ? null : { kind: "meal", meal: m })}
                    >
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {listDialog ? <GenerateListDialog defaultFrom={visibleRange("week", anchor).from} defaultTo={visibleRange("week", anchor).to} onClose={() => setListDialog(false)} /> : null}
    </div>
  );
};

type CellProps = {
  date: string;
  slot: Slot;
  compact: boolean;
  rows: ScheduledMeal[];
  mealsById: Map<string, Meal>;
  meals: Meal[];
  held: Held | null;
  busy: boolean;
  onPlace: (target: Target) => void;
  onDropAt: (e: DragEvent, target: Target) => void;
  onDragRow: (e: DragEvent, row: ScheduledMeal) => void;
  onPickUp: (row: ScheduledMeal, name: string) => void;
  onAdd: (mealId: string) => void;
  onMoveWithin: (row: ScheduledMeal, index: number) => void;
  onRemove: (row: ScheduledMeal) => void;
};

// The meals planned in one slot on one day. A drop target, with click-to-place
// and a picker so it also works without dragging.
const SlotCell = ({ date, slot, compact, rows, mealsById, meals, held, busy, onPlace, onDropAt, onDragRow, onPickUp, onAdd, onMoveWithin, onRemove }: CellProps) => {
  const label = `${slot.name} on ${dayjs(date).format("MMM D")}`;
  const allowDrop = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE) && e.preventDefault();

  return (
    <div className="cell" data-testid={`cell-${date}-${slot.id}`} onDragOver={allowDrop} onDrop={(e) => onDropAt(e, { date, slot_id: slot.id })}>
      <ul className="cell__rows">
        {rows.map((row, idx) => {
          const name = mealsById.get(row.meal_id)?.name ?? "…";
          return (
            <li key={row.position} className="cell__row" draggable onDragStart={(e) => onDragRow(e, row)} onDragOver={allowDrop} onDrop={(e) => onDropAt(e, { date, slot_id: slot.id, index: idx })}>
              <span className="cell__name" title={name}>
                {name}
              </span>
              <span className="cell__btns">
                {!compact ? (
                  <>
                    <button type="button" aria-label={`Move ${name} up in ${label}`} disabled={idx === 0 || busy} onClick={() => onMoveWithin(row, idx - 1)}>
                      ↑
                    </button>
                    <button type="button" aria-label={`Move ${name} down in ${label}`} disabled={idx === rows.length - 1 || busy} onClick={() => onMoveWithin(row, idx + 1)}>
                      ↓
                    </button>
                    <button type="button" aria-label={`Move ${name} to another day or slot`} onClick={() => onPickUp(row, name)}>
                      ⇄
                    </button>
                  </>
                ) : null}
                <button type="button" aria-label={`Remove ${name} from ${label}`} disabled={busy} onClick={() => onRemove(row)}>
                  ✕
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {held ? (
        <button type="button" className="cell__place" disabled={busy} aria-label={`Place here: ${label}`} onClick={() => onPlace({ date, slot_id: slot.id })}>
          {compact ? "+" : "Place here"}
        </button>
      ) : null}
      {!compact && !held ? (
        <select
          className="cell__add"
          aria-label={`Add a meal to ${label}`}
          value=""
          disabled={busy || meals.length === 0}
          onChange={(e) => e.target.value && onAdd(e.target.value)}
        >
          <option value="">+ Add meal</option>
          {meals.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
};

export default Calendar;

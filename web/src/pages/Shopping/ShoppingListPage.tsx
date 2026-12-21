import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import * as api from "../../api";
import type { ShoppingListDetail } from "../../api";
import { useApiMutation } from "../../hooks";
import { Skeleton } from "../../components/feedback/Skeleton";
import { EmptyState, QueryError } from "../../components/feedback/EmptyState";
import { useToast } from "../../components/feedback/Toast";
import { errorMessage } from "../../components/feedback/errors";
import { formatAmount } from "../../lib/meals";
import "./Shopping.scss";

const ShoppingListPage = () => {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["shopping-list", id];
  const detail = useQuery({ queryKey: key, queryFn: async () => (await api.getShoppingList(id)).data });
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState("");

  // Checking off is the thing done at the shop, so it updates at once and rolls back on failure.
  const check = useMutation({
    mutationFn: ({ itemId, checked }: { itemId: string; checked: boolean }) => api.setItemChecked(id, itemId, checked),
    onMutate: async ({ itemId, checked }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ShoppingListDetail>(key);
      if (previous) qc.setQueryData<ShoppingListDetail>(key, { ...previous, items: previous.items.map((i) => (i.id === itemId ? { ...i, checked } : i)) });
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(`${errorMessage(err)} The item was put back the way it was.`);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });

  const addItem = useApiMutation<void, unknown>({
    mutationFn: () => api.addManualItem(id, { name, amount: amount.trim() === "" ? 0 : Number(amount), unit }),
    invalidate: [key],
    onSuccess: () => {
      setName("");
      setAmount("");
      setUnit("");
    },
  });
  const delItem = useApiMutation<string, unknown>({ mutationFn: (itemId) => api.deleteItem(id, itemId), invalidate: [key], success: "Item removed." });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    addItem.mutate();
  };

  if (detail.isPending) return <div className="shopping-page"><Skeleton rows={5} height={44} /></div>;
  if (detail.isError)
    return (
      <div className="shopping-page">
        <QueryError message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />
        <Link to="/shopping">Back to your lists</Link>
      </div>
    );

  const { list, items } = detail.data;
  const done = items.filter((i) => i.checked).length;

  return (
    <div className="shopping-page">
      <Link to="/shopping">‹ All lists</Link>
      <header className="shopping-page__header">
        <h2>{list.name}</h2>
      </header>
      <p className="shopping-page__hint">
        {dayjs(list.start_date).format("MMM D")} – {dayjs(list.end_date).format("MMM D")} · {done} of {items.length} checked{list.archived ? " · archived" : ""}
      </p>

      {items.length === 0 ? (
        <EmptyState title="Nothing to buy">Nothing was planned in this range. Add your own items below.</EmptyState>
      ) : (
        <ul className="items">
          {items.map((item) => (
            <li key={item.id} className={`items__row${item.checked ? " is-checked" : ""}`}>
              <label>
                <input type="checkbox" checked={item.checked} onChange={(e) => check.mutate({ itemId: item.id, checked: e.target.checked })} />
                <span className="items__text">
                  {item.name}
                  {item.amount > 0 || item.unit ? <span className="items__amount"> — {formatAmount(item.amount, item.unit)}</span> : null}
                  {item.is_manual ? <span className="items__badge">added by you</span> : null}
                </span>
              </label>
              {item.is_manual ? (
                <button type="button" className="btn btn--small" aria-label={`Delete ${item.name}`} onClick={() => delItem.mutate(item.id)}>
                  Delete
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {!list.archived ? (
        <form className="items__add" onSubmit={submit}>
          <input aria-label="Item name" placeholder="Add an item" value={name} onChange={(e) => setName(e.target.value)} />
          <input aria-label="Item amount" className="items__small" placeholder="Amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input aria-label="Item unit" className="items__small" placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
          <button type="submit" className="btn btn--primary" disabled={addItem.isPending}>
            Add
          </button>
        </form>
      ) : null}
    </div>
  );
};

export default ShoppingListPage;

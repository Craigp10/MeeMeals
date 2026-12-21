import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import * as api from "../../api";
import { MAX_ACTIVE_LISTS, type ShoppingList } from "../../api";
import { useApiMutation } from "../../hooks";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { Skeleton } from "../../components/feedback/Skeleton";
import { EmptyState, QueryError } from "../../components/feedback/EmptyState";
import { errorMessage } from "../../components/feedback/errors";
import "./Shopping.scss";

const fmt = (d: string) => dayjs(d).format("MMM D");

const ShoppingLists = () => {
  const [showArchived, setShowArchived] = useState(false);
  const [archiving, setArchiving] = useState<ShoppingList | null>(null);
  const lists = useQuery({ queryKey: ["shopping-lists", showArchived], queryFn: async () => (await api.listShoppingLists(showArchived)).data });
  const archive = useApiMutation<string, unknown>({
    mutationFn: (id) => api.archiveShoppingList(id),
    invalidate: [["shopping-lists"], ["shopping-list"]],
    success: "List archived.",
    onSuccess: () => setArchiving(null),
  });

  const activeCount = (lists.data ?? []).filter((l) => !l.archived).length;

  return (
    <div className="shopping-page">
      <header className="shopping-page__header">
        <h2>Shopping lists</h2>
        <label className="shopping-page__toggle">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
        </label>
      </header>
      <p className="shopping-page__hint">
        {activeCount} of {MAX_ACTIVE_LISTS} active lists. Make a new one from the <Link to="/calendar">calendar</Link>.
      </p>

      {lists.isPending ? (
        <Skeleton rows={3} height={64} />
      ) : lists.isError ? (
        <QueryError message={errorMessage(lists.error)} onRetry={() => lists.refetch()} />
      ) : lists.data.length === 0 ? (
        <EmptyState title="No shopping lists yet">
          Plan some meals, then choose “Shopping list” on the <Link to="/calendar">calendar</Link>.
        </EmptyState>
      ) : (
        <ul className="list-cards">
          {lists.data.map((l) => (
            <li key={l.id} className={`list-card${l.archived ? " is-archived" : ""}`}>
              <Link to={`/shopping/${l.id}`}>
                <strong>{l.name}</strong>
                <span>
                  {fmt(l.start_date)} – {fmt(l.end_date)}
                  {l.archived ? " · archived" : ""}
                </span>
              </Link>
              {!l.archived ? (
                <button type="button" className="btn btn--small" onClick={() => setArchiving(l)}>
                  Archive
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {archiving ? (
        <ConfirmDialog title={`Archive "${archiving.name}"?`} confirmLabel="Archive" busy={archive.isPending} onConfirm={() => archive.mutate(archiving.id)} onCancel={() => setArchiving(null)}>
          <p>Archived lists leave your active lists and free up room for a new one. You can still open them from “Show archived”.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
};

export default ShoppingLists;

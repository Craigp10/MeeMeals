import { useState, type FormEvent } from "react";
import * as api from "../../api";
import type { Slot } from "../../api";
import { useQuery } from "@tanstack/react-query";
import { slotAccentClass, useSlots } from "../../slots";
import { useApiMutation } from "../../hooks";
import { moveItem } from "../../lib/array";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { Skeleton } from "../../components/feedback/Skeleton";
import { EmptyState, QueryError } from "../../components/feedback/EmptyState";
import { errorMessage } from "../../components/feedback/errors";
import "./Slots.scss";

const Slots = () => {
  const { slots, isPending, isError, error, refetch } = useSlots();
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Slot | null>(null);

  const create = useApiMutation<string, unknown>({
    mutationFn: (name) => api.createSlot(name),
    invalidate: [["slots"]],
    success: "Slot added.",
    onSuccess: () => setNewName(""),
  });
  const rename = useApiMutation<{ id: string; name: string }, unknown>({
    mutationFn: ({ id, name }) => api.renameSlot(id, name),
    invalidate: [["slots"]],
    success: "Slot renamed.",
    onSuccess: () => setRenaming(null),
  });
  const reorder = useApiMutation<string[], unknown>({
    mutationFn: (ids) => api.reorderSlots(ids),
    invalidate: [["slots"]],
  });

  const move = (idx: number, to: number) => reorder.mutate(moveItem(slots, idx, to).map((s) => s.id));

  return (
    <div className="slots-page">
      <h2>Meal slots</h2>
      <p className="slots-page__intro">Slots are the parts of your day you plan meals for. Name them however you like, and put them in the order you want them to appear.</p>

      <form
        className="slots-page__new"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          create.mutate(newName);
        }}
      >
        <input aria-label="New slot name" placeholder="New slot name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="btn btn--primary" disabled={create.isPending}>
          Add slot
        </button>
      </form>

      {isPending ? (
        <Skeleton rows={3} height={52} />
      ) : isError ? (
        <QueryError message={errorMessage(error)} onRetry={() => refetch()} />
      ) : slots.length === 0 ? (
        <EmptyState title="No slots yet">Add your first slot above — it will show up on the calendar.</EmptyState>
      ) : (
        <ol className="slots-list">
          {slots.map((slot, idx) => (
            <li key={slot.id} className={`slots-list__item ${slotAccentClass(slot.position)}`}>
              {renaming?.id === slot.id ? (
                <form
                  className="slots-list__rename"
                  onSubmit={(e) => {
                    e.preventDefault();
                    rename.mutate(renaming);
                  }}
                >
                  <input aria-label={`Rename ${slot.name}`} value={renaming.name} onChange={(e) => setRenaming({ id: slot.id, name: e.target.value })} autoFocus />
                  <button type="submit" className="btn btn--small btn--primary" disabled={rename.isPending}>
                    Save
                  </button>
                  <button type="button" className="btn btn--small" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <span className="slots-list__name">{slot.name}</span>
                  <span className="slots-list__actions">
                    <button type="button" className="btn btn--small" aria-label={`Move ${slot.name} up`} disabled={idx === 0 || reorder.isPending} onClick={() => move(idx, idx - 1)}>
                      ↑
                    </button>
                    <button type="button" className="btn btn--small" aria-label={`Move ${slot.name} down`} disabled={idx === slots.length - 1 || reorder.isPending} onClick={() => move(idx, idx + 1)}>
                      ↓
                    </button>
                    <button type="button" className="btn btn--small" onClick={() => setRenaming({ id: slot.id, name: slot.name })}>
                      Rename
                    </button>
                    <button type="button" className="btn btn--small" onClick={() => setDeleting(slot)}>
                      Delete
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ol>
      )}

      {deleting ? <DeleteSlot slot={deleting} onClose={() => setDeleting(null)} /> : null}
    </div>
  );
};

const DeleteSlot = ({ slot, onClose }: { slot: Slot; onClose: () => void }) => {
  const usage = useQuery({ queryKey: ["slot-usage", slot.id], queryFn: async () => (await api.getSlotUsage(slot.id)).data, gcTime: 0 });
  const del = useApiMutation<void, unknown>({
    mutationFn: () => api.deleteSlot(slot.id),
    invalidate: [["slots"], ["schedule"]],
    success: `"${slot.name}" deleted.`,
    onSuccess: onClose,
  });
  const count = usage.data?.scheduled_count ?? 0;

  return (
    <ConfirmDialog title={`Delete "${slot.name}"?`} confirmLabel="Delete slot" danger busy={del.isPending || usage.isPending} onConfirm={() => del.mutate()} onCancel={onClose}>
      {usage.isError ? (
        <p className="field-error">We couldn't check what's planned in this slot. {errorMessage(usage.error)}</p>
      ) : count > 0 ? (
        <p>
          {count} planned meal{count === 1 ? " is" : "s are"} scheduled in this slot. Deleting it removes {count === 1 ? "that entry" : "those entries"} from your calendar. The meals themselves stay in your library.
        </p>
      ) : (
        <p>Nothing is planned in this slot. Your meals stay in your library either way.</p>
      )}
    </ConfirmDialog>
  );
};

export default Slots;

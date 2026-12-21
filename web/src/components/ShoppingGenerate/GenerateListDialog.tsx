import { useState } from "react";
import { useNavigate } from "react-router-dom";
import * as api from "../../api";
import { MAX_LIST_RANGE_DAYS, type ShoppingListDetail } from "../../api";
import { useApiMutation } from "../../hooks";
import { Dialog } from "../feedback/Dialog";
import { errorMessage } from "../feedback/errors";

type Props = { defaultFrom: string; defaultTo: string; onClose: () => void };

// Pick a date range and turn what's planned in it into a shopping list.
export const GenerateListDialog = ({ defaultFrom, defaultTo, onClose }: Props) => {
  const navigate = useNavigate();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [error, setError] = useState("");

  const generate = useApiMutation<void, { data: ShoppingListDetail }>({
    mutationFn: () => api.generateShoppingList(from, to),
    invalidate: [["shopping-lists"]],
    success: "Shopping list created.",
    quietErrors: true,
    onSuccess: ({ data }) => {
      onClose();
      navigate(`/shopping/${data.list.id}`);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  return (
    <Dialog title="Make a shopping list" onClose={onClose}>
      <p>Everything planned in this range, added up by ingredient. A list covers up to {MAX_LIST_RANGE_DAYS} days.</p>
      <div className="meal-form__pair">
        <label className="meal-form__field">
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="meal-form__field">
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="dialog__actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn--primary"
          disabled={generate.isPending}
          onClick={() => {
            setError("");
            generate.mutate();
          }}
        >
          {generate.isPending ? "Making list…" : "Generate list"}
        </button>
      </div>
    </Dialog>
  );
};

-- +goose Up
CREATE TABLE shopping_lists (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_date  date NOT NULL,
    end_date    date NOT NULL,
    archived_at timestamptz,
    deleted_at  timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT shopping_lists_end_date_check CHECK (end_date >= start_date)
);

CREATE TABLE shopping_list_items (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    list_id    uuid NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    name       text NOT NULL,
    amount     numeric,
    unit       text,
    checked    boolean NOT NULL DEFAULT false,
    position   integer NOT NULL,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- Deferrable so a reorder can defer this constraint by name with
    -- SET CONSTRAINTS; see ADR 002's Log, 2026-12-13.
    CONSTRAINT shopping_list_items_list_id_position_key UNIQUE (list_id, position) DEFERRABLE INITIALLY IMMEDIATE
);

-- +goose Down
DROP TABLE shopping_list_items;
DROP TABLE shopping_lists;

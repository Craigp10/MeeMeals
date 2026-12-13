-- +goose Up
CREATE TABLE meal_slots (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       text NOT NULL,
    position   integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- Deferrable so a reorder can defer this constraint by name with
    -- SET CONSTRAINTS; see ADR 002's Log, 2026-12-13.
    CONSTRAINT meal_slots_user_id_position_key UNIQUE (user_id, position) DEFERRABLE INITIALLY IMMEDIATE,
    -- Not deferrable: stops two slots sharing a name, unrelated to ordering.
    CONSTRAINT meal_slots_user_id_name_key UNIQUE (user_id, name),
    CONSTRAINT meal_slots_id_user_id_key UNIQUE (id, user_id)
);

CREATE TABLE scheduled_meals (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scheduled_on date NOT NULL,
    slot_id      uuid NOT NULL,
    meal_id      uuid NOT NULL REFERENCES meals(id) ON DELETE RESTRICT,
    position     integer NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    -- Deferrable so a reorder can defer this constraint by name with
    -- SET CONSTRAINTS; see ADR 002's Log, 2026-12-13.
    CONSTRAINT scheduled_meals_user_id_scheduled_on_slot_id_position_key
        UNIQUE (user_id, scheduled_on, slot_id, position) DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT scheduled_meals_slot_id_user_id_fkey
        FOREIGN KEY (slot_id, user_id) REFERENCES meal_slots (id, user_id) ON DELETE CASCADE
);

CREATE INDEX scheduled_meals_user_id_scheduled_on_idx ON scheduled_meals (user_id, scheduled_on);

-- +goose Down
DROP TABLE scheduled_meals;
DROP TABLE meal_slots;

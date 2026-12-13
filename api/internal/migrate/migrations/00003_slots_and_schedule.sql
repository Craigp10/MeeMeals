-- +goose Up
CREATE TABLE meal_slots (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       text NOT NULL,
    position   integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT meal_slots_user_id_position_key UNIQUE (user_id, position) DEFERRABLE INITIALLY IMMEDIATE,
    UNIQUE (user_id, name)
);

CREATE TABLE scheduled_meals (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scheduled_on date NOT NULL,
    slot_id      uuid NOT NULL REFERENCES meal_slots(id) ON DELETE CASCADE,
    meal_id      uuid NOT NULL REFERENCES meals(id) ON DELETE RESTRICT,
    position     integer NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT scheduled_meals_user_id_scheduled_on_slot_id_position_key
        UNIQUE (user_id, scheduled_on, slot_id, position) DEFERRABLE INITIALLY IMMEDIATE
);

CREATE INDEX scheduled_meals_user_id_scheduled_on_idx ON scheduled_meals (user_id, scheduled_on);

-- +goose Down
DROP TABLE scheduled_meals;
DROP TABLE meal_slots;

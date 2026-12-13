-- +goose Up
CREATE TABLE meals (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id          uuid NOT NULL REFERENCES users(id),
    title             text NOT NULL,
    description       text,
    visibility        text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
    forked_from       uuid REFERENCES meals(id) ON DELETE RESTRICT,
    prep_time_minutes integer CHECK (prep_time_minutes >= 0),
    servings          integer CHECK (servings > 0),
    deleted_at        timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX meals_owner_id_idx ON meals (owner_id);
CREATE INDEX meals_forked_from_idx ON meals (forked_from);

CREATE TABLE meal_ingredients (
    id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    meal_id  uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
    position integer NOT NULL,
    name     text NOT NULL,
    amount   numeric,
    unit     text,
    -- Deferrable so a reorder can defer this constraint by name with
    -- SET CONSTRAINTS; see ADR 002's Log, 2026-12-13.
    CONSTRAINT meal_ingredients_meal_id_position_key UNIQUE (meal_id, position) DEFERRABLE INITIALLY IMMEDIATE
);

CREATE TABLE meal_steps (
    id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    meal_id  uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
    position integer NOT NULL,
    body     text NOT NULL,
    -- Deferrable so a reorder can defer this constraint by name with
    -- SET CONSTRAINTS; see ADR 002's Log, 2026-12-13.
    CONSTRAINT meal_steps_meal_id_position_key UNIQUE (meal_id, position) DEFERRABLE INITIALLY IMMEDIATE
);

CREATE TABLE meal_tags (
    meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
    tag     text NOT NULL,
    PRIMARY KEY (meal_id, tag)
);

-- +goose Down
DROP TABLE meal_tags;
DROP TABLE meal_steps;
DROP TABLE meal_ingredients;
DROP TABLE meals;

-- +goose Up
CREATE TABLE events (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id    uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    verb        text NOT NULL CHECK (verb <> ''),
    object_type text NOT NULL CHECK (object_type <> ''),
    object_id   uuid NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX events_occurred_at_idx ON events (occurred_at);

-- +goose Down
DROP TABLE events;

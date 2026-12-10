CREATE TYPE reservation_status AS ENUM (
  'HELD',
  'CONFIRMED',
  'CANCELLED',
  'EXPIRED'
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE RESTRICT,
  customer_email text NOT NULL,
  status reservation_status NOT NULL DEFAULT 'HELD',
  expires_at timestamptz,
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CONSTRAINT reservations_idempotency_per_session
    UNIQUE (session_id, idempotency_key),
  CONSTRAINT reservations_expiry_matches_status CHECK (
    (status = 'HELD' AND expires_at IS NOT NULL)
    OR (status <> 'HELD' AND expires_at IS NULL)
  )
);

CREATE INDEX reservations_session_occupancy_idx
  ON reservations (session_id, status, expires_at);

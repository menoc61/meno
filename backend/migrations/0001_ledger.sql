CREATE TABLE users (
 id uuid PRIMARY KEY, email text NOT NULL UNIQUE, password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE wallets (
 user_id uuid PRIMARY KEY REFERENCES users(id), available bigint NOT NULL DEFAULT 0 CHECK (available >= 0),
 reserved bigint NOT NULL DEFAULT 0 CHECK (reserved >= 0), version bigint NOT NULL DEFAULT 0
);
CREATE TABLE pricing (
 model text PRIMARY KEY, standard_credits_per_second bigint NOT NULL CHECK(standard_credits_per_second>0),
 fast_multiplier bigint NOT NULL CHECK(fast_multiplier>=1)
);
-- Initial pricing from the user's Decart example; verify against the account's price before launch.
INSERT INTO pricing VALUES ('lucy-2.6',2,2);
CREATE TABLE reservations (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES wallets(user_id), idempotency_key text NOT NULL,
 model text NOT NULL REFERENCES pricing(model), duration_seconds integer NOT NULL CHECK(duration_seconds BETWEEN 1 AND 120),
 fast boolean NOT NULL, reserved bigint NOT NULL CHECK(reserved>0), consumed bigint NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','consumed','refunded')),
 created_at timestamptz NOT NULL DEFAULT now(), settled_at timestamptz,
 UNIQUE(user_id,idempotency_key), CHECK(consumed BETWEEN 0 AND reserved)
);
CREATE INDEX reservations_user_created ON reservations(user_id,created_at DESC);
CREATE INDEX reservations_unsettled ON reservations(created_at) WHERE status='reserved';
CREATE TABLE ledger_entries (
 id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES wallets(user_id),
 reservation_id uuid REFERENCES reservations(id), event text NOT NULL,
 available_delta bigint NOT NULL, reserved_delta bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_user_created ON ledger_entries(user_id,id DESC);
CREATE TABLE purchases (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES wallets(user_id), idempotency_key text NOT NULL,
 checkout_id text UNIQUE, amount_cents bigint NOT NULL CHECK(amount_cents>0), credits bigint NOT NULL CHECK(credits>0),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid')), UNIQUE(user_id,idempotency_key)
);
CREATE TABLE stripe_events (id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());

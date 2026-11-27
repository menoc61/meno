ALTER TABLE purchases
  DROP CONSTRAINT purchases_provider_check,
  ADD CONSTRAINT purchases_provider_check
    CHECK (provider IN ('stripe_test', 'notchpay', 'manual')),
  ADD COLUMN refunded_amount bigint NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  ADD COLUMN refunded_credits bigint NOT NULL DEFAULT 0 CHECK (refunded_credits >= 0);

ALTER TABLE purchases
  ADD CONSTRAINT purchases_refund_bounds
  CHECK (refunded_amount <= amount_cents AND refunded_credits <= credits);

ALTER TABLE purchases DROP CONSTRAINT purchases_status_check;
ALTER TABLE purchases ADD CONSTRAINT purchases_status_check
  CHECK (status IN ('pending', 'processing', 'paid', 'partially_refunded', 'refunded', 'failed', 'canceled', 'expired'));

CREATE TABLE manual_payment_records (
  id uuid PRIMARY KEY,
  purchase_id uuid NOT NULL UNIQUE REFERENCES purchases(id),
  payment_method text NOT NULL CHECK (payment_method IN ('card', 'bank_transfer')),
  external_reference text NOT NULL UNIQUE,
  verification_note text NOT NULL CHECK (length(verification_note) BETWEEN 1 AND 1000),
  reason text NOT NULL CHECK (length(reason) BETWEEN 5 AND 500),
  verified_by uuid NOT NULL REFERENCES users(id),
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purchase_refunds (
  id uuid PRIMARY KEY,
  purchase_id uuid NOT NULL REFERENCES purchases(id),
  admin_id uuid NOT NULL REFERENCES users(id),
  amount bigint NOT NULL CHECK (amount > 0),
  credits bigint NOT NULL CHECK (credits > 0),
  external_reference text NOT NULL UNIQUE,
  reason text NOT NULL CHECK (length(reason) BETWEEN 5 AND 500),
  verification_note text NOT NULL CHECK (length(verification_note) BETWEEN 1 AND 1000),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX purchase_refunds_purchase_recorded ON purchase_refunds(purchase_id, recorded_at DESC);

CREATE TABLE notifications (
  id uuid PRIMARY KEY,
  recipient_id uuid NOT NULL REFERENCES users(id),
  event_key text NOT NULL,
  event_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  source_type text NOT NULL,
  source_id uuid NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (recipient_id, event_key)
);
CREATE INDEX notifications_recipient_created ON notifications(recipient_id, created_at DESC, id DESC);
CREATE INDEX notifications_unread ON notifications(recipient_id, created_at DESC) WHERE read_at IS NULL;

CREATE TABLE provider_balance_snapshots (
  id uuid PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('decart')),
  balance_credits bigint NOT NULL CHECK (balance_credits >= 0),
  observation_source text NOT NULL CHECK (observation_source IN ('api', 'manual_statement')),
  source_reference text NOT NULL,
  alert_threshold bigint NOT NULL CHECK (alert_threshold >= 0),
  observed_by uuid NOT NULL REFERENCES users(id),
  observed_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL CHECK (length(notes) BETWEEN 1 AND 500)
);
CREATE INDEX provider_balance_latest ON provider_balance_snapshots(provider, observed_at DESC);

COMMENT ON TABLE manual_payment_records IS
  'Admin-verified card/bank payment context. Meno never stores card numbers or bank credentials.';
COMMENT ON TABLE purchase_refunds IS
  'Audited record of an externally completed refund; this table does not initiate a provider refund.';
COMMENT ON TABLE notifications IS
  'Durable per-account and per-admin in-app notification inbox; event keys make writes idempotent.';
COMMENT ON TABLE provider_balance_snapshots IS
  'Timestamped provider balance observation. API results and operator-entered statements remain distinguishable.';

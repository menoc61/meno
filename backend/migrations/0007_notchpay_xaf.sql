ALTER TABLE credit_packs
  ADD COLUMN amount_xaf bigint
  CHECK (amount_xaf IS NULL OR amount_xaf BETWEEN 100 AND 100000000);

ALTER TABLE purchases
  ADD COLUMN provider text NOT NULL DEFAULT 'stripe_test'
    CHECK (provider IN ('stripe_test', 'notchpay')),
  ADD COLUMN currency text NOT NULL DEFAULT 'usd'
    CHECK (currency IN ('usd', 'xaf')),
  ADD COLUMN provider_reference text UNIQUE,
  ADD COLUMN provider_payment_id text UNIQUE,
  ADD COLUMN authorization_url text;

ALTER TABLE purchases DROP CONSTRAINT purchases_status_check;
ALTER TABLE purchases ADD CONSTRAINT purchases_status_check
  CHECK (status IN ('pending', 'processing', 'paid', 'failed', 'canceled', 'expired'));

COMMENT ON COLUMN purchases.amount_cents IS
  'Integer minor-unit amount snapshot: USD cents or whole XAF francs, selected by currency.';
COMMENT ON COLUMN purchases.provider_reference IS
  'Meno-generated idempotent reference sent to Notch Pay; distinct from a Stripe Checkout Session ID.';
COMMENT ON COLUMN credit_packs.amount_xaf IS
  'Separately configured whole-XAF price. NULL keeps local checkout disabled for this pack.';

CREATE TABLE notchpay_events (
  event_key text PRIMARY KEY,
  event_type text NOT NULL,
  payment_id text NOT NULL,
  reference text NOT NULL,
  payload_sha256 text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notchpay_events_reference_created ON notchpay_events(reference, received_at DESC);

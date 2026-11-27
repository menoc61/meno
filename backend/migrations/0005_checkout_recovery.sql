ALTER TABLE purchases ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

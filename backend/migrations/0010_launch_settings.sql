CREATE TABLE site_launch_settings (
    id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    prelaunch boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid REFERENCES users(id)
);

INSERT INTO site_launch_settings (id, prelaunch) VALUES (1, false);

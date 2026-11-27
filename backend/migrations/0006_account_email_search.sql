-- Email addresses are normalized to lowercase at registration. This pattern
-- operator index keeps prefix searches indexable as the account table grows.
CREATE INDEX IF NOT EXISTS users_email_prefix_idx
  ON users (email text_pattern_ops);

ALTER TABLE users
  ADD COLUMN email_verified_at TIMESTAMPTZ(3),
  ADD COLUMN avatar_key VARCHAR(60) CHECK (avatar_key ~ '^[a-z0-9-]+$'),
  ADD COLUMN totp_secret VARCHAR(200),
  ADD COLUMN totp_pending VARCHAR(200),
  ADD COLUMN totp_last_step INT,
  ADD COLUMN block_reason VARCHAR(300) NOT NULL DEFAULT '',
  ADD COLUMN password_changed_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN deletion_at TIMESTAMPTZ(3),
  ADD COLUMN deleted_at TIMESTAMPTZ(3);
UPDATE users SET email_verified_at = created_at, password_changed_at = created_at;
CREATE INDEX users_deletion_idx ON users(deletion_at) WHERE deletion_at IS NOT NULL AND deleted_at IS NULL;

ALTER TABLE auth_sessions
  ADD COLUMN id SERIAL UNIQUE,
  ADD COLUMN ip VARCHAR(45) NOT NULL DEFAULT '',
  ADD COLUMN last_seen_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN confirmed_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE auth_sessions SET confirmed_at = created_at;

CREATE TABLE security_events (
  id BIGSERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id INT REFERENCES users(id) ON DELETE SET NULL,
  kind VARCHAR(40) NOT NULL,
  ip VARCHAR(45) NOT NULL DEFAULT '',
  user_agent VARCHAR(200) NOT NULL DEFAULT '',
  details VARCHAR(300) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX security_events_user_idx ON security_events(user_id, id DESC);

CREATE TABLE account_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('email', 'mfa')),
  payload VARCHAR(100) NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX account_tokens_user_idx ON account_tokens(user_id, kind);

CREATE TABLE recovery_codes (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash CHAR(64) NOT NULL,
  used_at TIMESTAMPTZ(3),
  PRIMARY KEY (user_id, code_hash)
);

CREATE TABLE login_attempts (
  id BIGSERIAL PRIMARY KEY,
  subject VARCHAR(100) NOT NULL,
  ip VARCHAR(45) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX login_attempts_subject_idx ON login_attempts(subject, ip, created_at);

CREATE TABLE notification_settings (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  new_device BOOLEAN NOT NULL DEFAULT TRUE,
  replies BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE invitations (
  id SERIAL PRIMARY KEY,
  email VARCHAR(100) NOT NULL CHECK (email = lower(email)),
  role VARCHAR(10) NOT NULL CHECK (role IN ('author', 'admin')),
  token_hash CHAR(64) NOT NULL UNIQUE,
  invited_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  accepted_at TIMESTAMPTZ(3)
);
CREATE UNIQUE INDEX invitations_pending_idx ON invitations(email) WHERE accepted_at IS NULL;

ALTER TABLE audit_log ADD COLUMN details VARCHAR(500) NOT NULL DEFAULT '', ADD COLUMN ip VARCHAR(45) NOT NULL DEFAULT '';
ALTER TABLE comments ADD COLUMN reply_notified BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE comments SET reply_notified = TRUE WHERE status = 'approved';

CREATE FUNCTION keep_last_admin() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role = 'admin' AND NOT OLD.is_blocked AND OLD.deletion_at IS NULL
    AND (TG_OP = 'DELETE' OR NEW.role <> 'admin' OR NEW.is_blocked OR NEW.deletion_at IS NOT NULL) THEN
    PERFORM pg_advisory_xact_lock(hashtext('keep_last_admin'));
    IF NOT EXISTS (SELECT 1 FROM users WHERE id <> OLD.id AND role = 'admin' AND NOT is_blocked AND deletion_at IS NULL) THEN
      RAISE EXCEPTION 'last admin' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_last_admin BEFORE UPDATE OR DELETE ON users FOR EACH ROW EXECUTE FUNCTION keep_last_admin();

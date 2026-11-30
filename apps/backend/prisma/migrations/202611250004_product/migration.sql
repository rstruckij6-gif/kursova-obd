ALTER TABLE users ADD COLUMN is_blocked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN bio VARCHAR(300) NOT NULL DEFAULT '';
ALTER TABLE auth_sessions ADD COLUMN created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE auth_sessions ADD COLUMN user_agent VARCHAR(200) NOT NULL DEFAULT '';

CREATE TABLE password_resets (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ(3) NOT NULL
);
CREATE TABLE media (
  id SERIAL PRIMARY KEY,
  key VARCHAR(80) NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]+$'),
  alt VARCHAR(200) NOT NULL DEFAULT '',
  credit VARCHAR(120) NOT NULL DEFAULT '',
  license VARCHAR(80) NOT NULL DEFAULT '',
  source_url VARCHAR(300) NOT NULL DEFAULT '',
  width INT NOT NULL CHECK (width > 0),
  height INT NOT NULL CHECK (height > 0),
  uploaded_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE articles ADD COLUMN cover_id INT REFERENCES media(id) ON DELETE SET NULL;
ALTER TABLE articles ADD COLUMN search_vector TSVECTOR GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('simple', lead), 'B') || setweight(to_tsvector('simple', body), 'C')
) STORED;
CREATE INDEX articles_search_idx ON articles USING GIN(search_vector);

CREATE TABLE briefs (
  id SERIAL PRIMARY KEY,
  title VARCHAR(160) NOT NULL CHECK (length(btrim(title)) >= 3),
  body VARCHAR(600) NOT NULL DEFAULT '',
  published_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX briefs_published_idx ON briefs(published_at DESC);
CREATE TABLE bookmarks (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, article_id)
);
CREATE TABLE reading_history (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, article_id)
);
CREATE INDEX reading_history_recent_idx ON reading_history(user_id, read_at DESC);
CREATE TABLE follows (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id INT REFERENCES authors(id) ON DELETE CASCADE,
  category_id INT REFERENCES categories(id) ON DELETE CASCADE,
  UNIQUE (user_id, author_id),
  UNIQUE (user_id, category_id),
  CONSTRAINT follows_target_check CHECK (num_nonnulls(author_id, category_id) = 1)
);
CREATE TABLE comment_likes (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment_id INT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, comment_id)
);
CREATE INDEX comment_likes_comment_idx ON comment_likes(comment_id);
CREATE TABLE comment_reports (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment_id INT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  reason VARCHAR(300) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, comment_id)
);
CREATE INDEX comment_reports_comment_idx ON comment_reports(comment_id);
CREATE TABLE newsletter_subscribers (
  id SERIAL PRIMARY KEY,
  email VARCHAR(100) NOT NULL UNIQUE CHECK (email = lower(email)),
  token_hash CHAR(64) NOT NULL UNIQUE,
  confirmed_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE article_revisions (
  id SERIAL PRIMARY KEY,
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  lead VARCHAR(400) NOT NULL,
  body TEXT NOT NULL,
  saved_by INT REFERENCES users(id) ON DELETE SET NULL,
  saved_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX article_revisions_article_idx ON article_revisions(article_id, saved_at DESC);
CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX audit_log_recent_idx ON audit_log(created_at DESC);

CREATE FUNCTION keep_article_revision() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  editor INT := NULLIF(current_setting('app.user_id', TRUE), '')::INT;
BEGIN
  IF (OLD.title, OLD.lead, OLD.body) IS DISTINCT FROM (NEW.title, NEW.lead, NEW.body) AND NOT EXISTS (
    SELECT 1 FROM article_revisions WHERE article_id = OLD.id AND saved_by IS NOT DISTINCT FROM editor
      AND saved_at > CURRENT_TIMESTAMP - INTERVAL '5 minutes'
  ) THEN
    INSERT INTO article_revisions(article_id, title, lead, body, saved_by) VALUES (OLD.id, OLD.title, OLD.lead, OLD.body, editor);
    DELETE FROM article_revisions WHERE id IN (
      SELECT id FROM article_revisions WHERE article_id = OLD.id ORDER BY saved_at DESC, id DESC OFFSET 30
    );
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER article_revision_log AFTER UPDATE OF title, lead, body ON articles FOR EACH ROW EXECUTE FUNCTION keep_article_revision();

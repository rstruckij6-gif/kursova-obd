CREATE TABLE article_status_history (
  id SERIAL PRIMARY KEY,
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  old_status VARCHAR(10),
  new_status VARCHAR(10) NOT NULL,
  changed_by INT REFERENCES users(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX article_status_history_article_idx ON article_status_history(article_id, changed_at);

CREATE FUNCTION guard_article() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'Нова стаття має бути чернеткою' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('review', 'scheduled', 'published')) OR
      (OLD.status = 'review' AND NEW.status IN ('draft', 'scheduled', 'published')) OR
      (OLD.status = 'scheduled' AND NEW.status IN ('draft', 'published')) OR
      (OLD.status = 'published' AND NEW.status = 'archived') OR
      (OLD.status = 'archived' AND NEW.status IN ('draft', 'published'))
    ) THEN
      RAISE EXCEPTION 'Недопустимий перехід статусу: % - %', OLD.status, NEW.status USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'scheduled' AND (NEW.scheduled_at IS NULL OR NEW.scheduled_at <= CURRENT_TIMESTAMP) THEN
      RAISE EXCEPTION 'Час публікації має бути в майбутньому' USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'published' THEN
      NEW.published_at := COALESCE(NEW.published_at, CURRENT_TIMESTAMP);
    END IF;
    IF NEW.status <> 'scheduled' THEN
      NEW.scheduled_at := NULL;
    END IF;
  END IF;
  IF (NEW.title, NEW.lead, NEW.body, NEW.status, NEW.category_id, NEW.author_id) IS DISTINCT FROM
     (OLD.title, OLD.lead, OLD.body, OLD.status, OLD.category_id, OLD.author_id) THEN
    NEW.updated_at := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER article_guard BEFORE INSERT OR UPDATE ON articles FOR EACH ROW EXECUTE FUNCTION guard_article();

CREATE FUNCTION log_article_status() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO article_status_history(article_id, old_status, new_status, changed_by)
    VALUES (NEW.id, NULL, NEW.status, NULLIF(current_setting('app.user_id', TRUE), '')::INT);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO article_status_history(article_id, old_status, new_status, changed_by)
    VALUES (NEW.id, OLD.status, NEW.status, NULLIF(current_setting('app.user_id', TRUE), '')::INT);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER article_status_log AFTER INSERT OR UPDATE OF status ON articles FOR EACH ROW EXECUTE FUNCTION log_article_status();

CREATE FUNCTION guard_comment() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM articles WHERE id = NEW.article_id AND status = 'published') THEN
    RAISE EXCEPTION 'Коментувати можна лише опубліковану статтю' USING ERRCODE = '23514';
  END IF;
  IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM comments WHERE id = NEW.parent_id AND status = 'approved' AND parent_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Відповісти можна лише на схвалений коментар першого рівня' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comment_guard BEFORE INSERT ON comments FOR EACH ROW EXECUTE FUNCTION guard_comment();

CREATE FUNCTION publish_due_articles() RETURNS INT LANGUAGE plpgsql AS $$
DECLARE
  affected INT;
BEGIN
  UPDATE articles SET status = 'published', published_at = scheduled_at, version = version + 1
  WHERE status = 'scheduled' AND scheduled_at <= CURRENT_TIMESTAMP;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END $$;

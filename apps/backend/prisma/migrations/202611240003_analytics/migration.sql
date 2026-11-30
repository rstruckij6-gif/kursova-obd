CREATE TABLE article_views (
  id BIGSERIAL PRIMARY KEY,
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  visitor_hash CHAR(64) NOT NULL,
  viewed_on DATE NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Kyiv')::DATE),
  UNIQUE (article_id, visitor_hash, viewed_on)
);
CREATE INDEX article_views_day_idx ON article_views(viewed_on, article_id);

CREATE FUNCTION count_article_views() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE articles a SET views_count = a.views_count + n.total
    FROM (SELECT article_id, COUNT(*)::INT AS total FROM changed_rows GROUP BY article_id) n WHERE a.id = n.article_id;
  ELSE
    UPDATE articles a SET views_count = a.views_count - n.total
    FROM (SELECT article_id, COUNT(*)::INT AS total FROM changed_rows GROUP BY article_id) n WHERE a.id = n.article_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER article_views_added AFTER INSERT ON article_views REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION count_article_views();
CREATE TRIGGER article_views_removed AFTER DELETE ON article_views REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION count_article_views();

CREATE VIEW article_popularity AS
SELECT a.id, a.slug, a.title, a.author_id, a.category_id, a.published_at, a.views_count,
  COALESCE(v.week_views, 0)::INT AS week_views,
  COALESCE(c.comments_count, 0)::INT AS comments_count,
  ROUND((COALESCE(v.week_views, 0) + COALESCE(c.comments_count, 0) * 5 + a.views_count * 0.1)::NUMERIC, 1) AS popularity
FROM articles a
LEFT JOIN (
  SELECT article_id, COUNT(*) AS week_views FROM article_views
  WHERE viewed_on > (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Kyiv')::DATE - 7 GROUP BY article_id
) v ON v.article_id = a.id
LEFT JOIN (
  SELECT article_id, COUNT(*) AS comments_count FROM comments WHERE status = 'approved' GROUP BY article_id
) c ON c.article_id = a.id
WHERE a.status = 'published';

CREATE VIEW moderation_queue AS
SELECT c.id, c.body, c.created_at, u.display_name, a.id AS article_id, a.title AS article_title
FROM comments c JOIN users u ON u.id = c.user_id JOIN articles a ON a.id = c.article_id
WHERE c.status = 'pending';

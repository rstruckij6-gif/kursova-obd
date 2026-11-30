ALTER TABLE articles ALTER COLUMN search_vector SET EXPRESSION AS (
  setweight(to_tsvector('simple', lower(title COLLATE pg_c_utf8)), 'A') || setweight(to_tsvector('simple', lower(lead COLLATE pg_c_utf8)), 'B') || setweight(to_tsvector('simple', lower(body COLLATE pg_c_utf8)), 'C')
);

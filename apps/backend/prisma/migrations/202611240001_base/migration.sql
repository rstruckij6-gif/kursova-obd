CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(100) NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(80) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'reader' CHECK (role IN ('reader', 'author', 'admin')),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE auth_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX auth_sessions_user_idx ON auth_sessions(user_id);

CREATE TABLE authors (
  id SERIAL PRIMARY KEY,
  user_id INT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  full_name VARCHAR(100) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  position VARCHAR(100) NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(60) NOT NULL UNIQUE,
  slug VARCHAR(80) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description VARCHAR(240) NOT NULL DEFAULT '',
  hue SMALLINT NOT NULL DEFAULT 220 CHECK (hue BETWEEN 0 AND 359)
);

CREATE TABLE tags (
  id SERIAL PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE,
  slug VARCHAR(60) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

CREATE TABLE articles (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title VARCHAR(160) NOT NULL CHECK (length(btrim(title)) >= 3),
  lead VARCHAR(400) NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  author_id INT NOT NULL REFERENCES authors(id) ON DELETE RESTRICT,
  category_id INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  status VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'scheduled', 'published', 'archived')),
  scheduled_at TIMESTAMPTZ(3),
  published_at TIMESTAMPTZ(3),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  cover_seed INT NOT NULL DEFAULT 1,
  views_count INT NOT NULL DEFAULT 0 CHECK (views_count >= 0),
  reading_minutes INT GENERATED ALWAYS AS (GREATEST(1, length(body) / 900 + 1)) STORED,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT articles_schedule_check CHECK (status <> 'scheduled' OR scheduled_at IS NOT NULL),
  CONSTRAINT articles_published_check CHECK (status NOT IN ('published', 'archived') OR published_at IS NOT NULL),
  CONSTRAINT articles_content_check CHECK (status = 'draft' OR (length(btrim(lead)) >= 10 AND length(btrim(body)) >= 50))
);
CREATE INDEX articles_feed_idx ON articles(published_at DESC) WHERE status = 'published';
CREATE INDEX articles_schedule_idx ON articles(scheduled_at) WHERE status = 'scheduled';
CREATE INDEX articles_author_idx ON articles(author_id);
CREATE INDEX articles_category_idx ON articles(category_id);

CREATE TABLE article_tags (
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  tag_id INT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, tag_id)
);
CREATE INDEX article_tags_tag_idx ON article_tags(tag_id);

CREATE TABLE comments (
  id SERIAL PRIMARY KEY,
  article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  parent_id INT,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body VARCHAR(2000) NOT NULL CHECK (length(btrim(body)) >= 2),
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'spam')),
  moderated_by INT REFERENCES users(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (id, article_id),
  CONSTRAINT comments_parent_fk FOREIGN KEY (parent_id, article_id) REFERENCES comments(id, article_id) ON DELETE CASCADE,
  CONSTRAINT comments_moderation_check CHECK ((status = 'pending') = (moderated_at IS NULL))
);
CREATE INDEX comments_article_idx ON comments(article_id, status, created_at);
CREATE INDEX comments_pending_idx ON comments(created_at) WHERE status = 'pending';

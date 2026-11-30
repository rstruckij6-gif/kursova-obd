import fs from 'node:fs/promises';
import path from 'node:path';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import pg from 'pg';
import sharp from 'sharp';
import { root } from './database.ts';

interface Account { email: string; password: string; display_name: string; role: string }
interface DemoArticle {
  slug: string; title: string; lead: string; body: string; author: string; category: string;
  tags: string[]; status: string; days: number; weight: number; featured?: boolean;
}
interface Demo {
  authors: { slug: string; full_name: string; position: string; bio: string; user?: string }[];
  categories: { slug: string; name: string; description: string; hue: number }[];
  tags: { slug: string; name: string }[];
  articles: DemoArticle[];
  briefs: { title: string; body: string; hours: number }[];
  comments: { article: string; user: string; body: string; status: string; reply?: { user: string; body: string } }[];
}

const read = async <T>(name: string) => JSON.parse(await fs.readFile(path.join(root, 'data', name), 'utf8')) as T;

function hash(password: string) {
  const salt = randomBytes(16);
  const key = pbkdf2Sync(password, salt, 600000, 32, 'sha256');
  return `pbkdf2-sha256$600000$${salt.toString('base64')}$${key.toString('base64')}`;
}

interface Photo { key: string; file: string; alt: string; credit: string; license: string; source_url: string }
async function preparePhotos(photos: Photo[]) {
  const target = path.join(root, '.local/media');
  await fs.mkdir(target, { recursive: true });
  const ready = new Set(await fs.readdir(target));
  for (const photo of photos)
    for (const width of [480, 960, 1600])
      if (!ready.has(`${photo.key}-${width}.webp`))
        await sharp(path.join(root, 'data/photos', photo.file)).resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(target, `${photo.key}-${width}.webp`));
}
async function enrich(db: pg.Client) {
  const [photos, demo] = await Promise.all([read<Photo[]>('photos.json'), read<Demo>('demo.json')]);
  await preparePhotos(photos);
  const done = await db.query('SELECT 1 FROM media LIMIT 1');
  if (done.rowCount) return;
  await db.query('BEGIN');
  try {
    for (const item of demo.articles) {
      await db.query('UPDATE articles SET body = $2, is_featured = $3 WHERE slug = $1 AND version = 1 AND body <> $2', [item.slug, item.body, item.featured ?? false]);
      const added = await db.query<{ id: number }>(
        `INSERT INTO articles(slug, title, lead, body, author_id, category_id, is_featured, cover_seed)
         SELECT $1, $2, $3, $4, w.id, c.id, $7, $8 FROM authors w, categories c WHERE w.slug = $5 AND c.slug = $6 ON CONFLICT (slug) DO NOTHING RETURNING id`,
        [item.slug, item.title, item.lead, item.body, item.author, item.category, item.featured ?? false, 5000 + item.days * 37],
      );
      const id = added.rows[0]?.id;
      if (!id) continue;
      await db.query('INSERT INTO article_tags SELECT $1::INT, id FROM tags WHERE slug = ANY($2)', [id, item.tags]);
      await db.query("UPDATE articles SET status = 'published', published_at = CURRENT_TIMESTAMP - make_interval(days => $2, hours => 1) WHERE id = $1", [id, item.days]);
      await db.query(
        `INSERT INTO article_views(article_id, visitor_hash, viewed_on)
         SELECT $1::INT, encode(sha256(convert_to('demo-' || $1::INT::TEXT || '-' || d || '-' || n, 'UTF8')), 'hex'), (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Kyiv')::DATE - d
         FROM generate_series(0, $2::INT) d CROSS JOIN generate_series(1, $3::INT) n`,
        [id, item.days, item.weight],
      );
    }
    for (const photo of photos) {
      const info = await sharp(path.join(root, 'data/photos', photo.file)).metadata();
      await db.query(
        'WITH added AS (INSERT INTO media(key, alt, credit, license, source_url, width, height) VALUES ($1::TEXT, $2, $3, $4, $5, $6, $7) RETURNING id) UPDATE articles SET cover_id = added.id FROM added WHERE slug = $1::TEXT',
        [photo.key, photo.alt, photo.credit, photo.license, photo.source_url, info.width, info.height],
      );
    }
    for (const item of demo.briefs)
      await db.query('INSERT INTO briefs(title, body, published_at) VALUES ($1, $2, CURRENT_TIMESTAMP - make_interval(hours => $3))', [item.title, item.body, item.hours]);
    await db.query('DELETE FROM article_revisions');
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

export async function seed(url: string) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const existing = await db.query<{ total: number }>('SELECT COUNT(*)::INT AS total FROM users');
    if (existing.rows[0]?.total) {
      await enrich(db);
      return;
    }
    const [accounts, demo] = await Promise.all([read<Account[]>('demo-accounts.json'), read<Demo>('demo.json')]);
    await db.query('BEGIN');
    const insert = async (sql: string, values: unknown[]) => {
      const result = await db.query<{ id: number }>(`${sql} RETURNING id`, values);
      const id = result.rows[0]?.id;
      if (!id) throw new Error('Демозапис не створено');
      return id;
    };
    const lookup = (map: Map<string, number>, key: string) => {
      const id = map.get(key);
      if (!id) throw new Error(`Невідомий ключ демоданих: ${key}`);
      return id;
    };
    const users = new Map<string, number>(), authors = new Map<string, number>();
    const categories = new Map<string, number>(), tags = new Map<string, number>(), articles = new Map<string, number>();
    for (const item of accounts)
      users.set(item.email, await insert('INSERT INTO users(email,password_hash,display_name,role,email_verified_at) VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP)', [item.email, hash(item.password), item.display_name, item.role]));
    for (const item of demo.authors)
      authors.set(item.slug, await insert('INSERT INTO authors(slug,full_name,position,bio,user_id) VALUES ($1,$2,$3,$4,$5)', [item.slug, item.full_name, item.position, item.bio, item.user ? lookup(users, item.user) : null]));
    for (const item of demo.categories)
      categories.set(item.slug, await insert('INSERT INTO categories(slug,name,description,hue) VALUES ($1,$2,$3,$4)', [item.slug, item.name, item.description, item.hue]));
    for (const item of demo.tags)
      tags.set(item.slug, await insert('INSERT INTO tags(slug,name) VALUES ($1,$2)', [item.slug, item.name]));
    const admin = lookup(users, 'admin@kontur.test');
    await db.query("SELECT set_config('app.user_id', $1, TRUE)", [String(admin)]);
    for (const [index, item] of demo.articles.entries()) {
      const id = await insert(
        `INSERT INTO articles(slug,title,lead,body,author_id,category_id,is_featured,cover_seed,created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_TIMESTAMP - make_interval(days => $9))`,
        [item.slug, item.title, item.lead, item.body, lookup(authors, item.author), lookup(categories, item.category), item.featured ?? false, 1000 + index * 7919, Math.max(item.days, 0) + 3],
      );
      articles.set(item.slug, id);
      for (const tag of item.tags) await db.query('INSERT INTO article_tags VALUES ($1,$2)', [id, lookup(tags, tag)]);
      if (item.status === 'review') await db.query("UPDATE articles SET status='review' WHERE id=$1", [id]);
      if (item.status === 'scheduled')
        await db.query("UPDATE articles SET status='scheduled', scheduled_at=date_trunc('hour',CURRENT_TIMESTAMP) + make_interval(days => $2) WHERE id=$1", [id, -item.days]);
      if (item.status === 'published' || item.status === 'archived') {
        await db.query("UPDATE articles SET status='published', published_at=CURRENT_TIMESTAMP - make_interval(days => $2, hours => 2) WHERE id=$1", [id, item.days]);
        await db.query(
          `INSERT INTO article_views(article_id,visitor_hash,viewed_on)
           SELECT $1::INT, encode(sha256(convert_to('demo-' || $1::INT::TEXT || '-' || d || '-' || n, 'UTF8')), 'hex'),
                  (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Kyiv')::DATE - d
           FROM generate_series(0, $2::INT) d
           CROSS JOIN LATERAL generate_series(1, GREATEST(1, ($3::NUMERIC * (0.25 + exp(-($2::INT - d) / 6.0)) * (0.8 + ((d * 37 + $1::INT * 13) % 45) / 100.0))::INT)) n`,
          [id, item.days, item.weight],
        );
      }
      if (item.status === 'archived') await db.query("UPDATE articles SET status='archived' WHERE id=$1", [id]);
      await db.query('UPDATE article_status_history SET changed_at = changed_at + make_interval(secs => id) - make_interval(days => $2) WHERE article_id=$1', [id, Math.max(item.days, 0) + 1]);
    }
    for (const item of demo.comments) {
      const article = lookup(articles, item.article);
      const moderated = item.status !== 'pending';
      const parent = await insert(
        `INSERT INTO comments(article_id,user_id,body,status,moderated_by,moderated_at,created_at)
         VALUES ($1,$2,$3,$4,$5,CASE WHEN $6 THEN CURRENT_TIMESTAMP END,CURRENT_TIMESTAMP - make_interval(hours => $7))`,
        [article, lookup(users, item.user), item.body, item.status, moderated ? admin : null, moderated, 2 + item.body.length],
      );
      if (item.reply)
        await db.query(
          "INSERT INTO comments(article_id,parent_id,user_id,body,status,moderated_by,moderated_at) VALUES ($1,$2,$3,$4,'approved',$5,CURRENT_TIMESTAMP)",
          [article, parent, lookup(users, item.reply.user), item.reply.body, admin],
        );
    }
    await db.query('COMMIT');
    await enrich(db);
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}

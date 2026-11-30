import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { HttpError, object, optional, queryInteger } from '../common/validation.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const cardColumns = Prisma.sql`a.id, a.slug, a.title, a.lead, a.published_at, a.reading_minutes, a.views_count, a.cover_seed, v.key AS cover, v.alt AS cover_alt, v.credit AS cover_credit, v.source_url AS cover_source,
  (SELECT COUNT(*)::INT FROM comments x WHERE x.article_id = a.id AND x.status = 'approved') AS comments_count, a.is_featured,
  c.name AS category, c.slug AS category_slug, c.hue, w.full_name AS author, w.slug AS author_slug`;
export const cardSource = Prisma.sql`articles a JOIN categories c ON c.id = a.category_id JOIN authors w ON w.id = a.author_id LEFT JOIN media v ON v.id = a.cover_id`;

export interface ArticleCard {
  id: number;
  slug: string;
  title: string;
}
const orders: Record<string, Prisma.Sql> = {
  newest: Prisma.sql`a.published_at DESC, a.id DESC`,
  oldest: Prisma.sql`a.published_at, a.id`,
  popular: Prisma.sql`a.views_count DESC, a.id DESC`,
  short: Prisma.sql`a.reading_minutes, a.published_at DESC`,
};
export const likePattern = (value: string) => `%${value.replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class ArticlesService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async home() {
    const [featured, latest, popular, categories, counts, briefs] = await Promise.all([
      this.db.$queryRaw<ArticleCard[]>`SELECT ${cardColumns} FROM ${cardSource} WHERE a.status = 'published' AND a.is_featured ORDER BY a.published_at DESC LIMIT 4`,
      this.db.$queryRaw<ArticleCard[]>`SELECT ${cardColumns} FROM ${cardSource} WHERE a.status = 'published' ORDER BY a.published_at DESC LIMIT 13`,
      this.db.$queryRaw<ArticleCard[]>`SELECT ${cardColumns}, p.week_views FROM ${cardSource} JOIN article_popularity p ON p.id = a.id ORDER BY p.week_views DESC, p.popularity DESC LIMIT 6`,
      this.db.$queryRaw`SELECT c.id, c.name, c.slug, c.description, c.hue, COUNT(a.id)::INT AS total FROM categories c LEFT JOIN articles a ON a.category_id = c.id AND a.status = 'published' GROUP BY c.id ORDER BY c.id`,
      this.db.$queryRaw<{ articles: number }[]>`SELECT (SELECT COUNT(*)::INT FROM articles WHERE status = 'published') AS articles, (SELECT COUNT(*)::INT FROM authors WHERE is_active) AS authors, (SELECT COALESCE(SUM(views_count), 0)::INT FROM articles) AS views`,
      this.db.$queryRaw`SELECT id, title, body, published_at FROM briefs WHERE published_at <= CURRENT_TIMESTAMP ORDER BY published_at DESC LIMIT 8`,
    ]);
    return { featured, latest, popular, categories, counts: counts[0], briefs };
  }

  list(input: unknown) {
    const query = object(input);
    const q = optional(query.q, 'q', 100);
    const category = optional(query.category, 'category');
    const tag = optional(query.tag, 'tag');
    const author = optional(query.author, 'author');
    const order = orders[optional(query.sort, 'sort', 20) || 'newest'];
    if (!order) throw new HttpError(400, 'Оберіть сортування', { sort: 'Невідомий спосіб' });
    const where = [Prisma.sql`a.status = 'published'`];
    if (q) {
      const terms = q.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.map((word) => `${word.length > 5 ? word.slice(0, -2) : word}:*`) ?? [];
      where.push(terms.length ? Prisma.sql`a.search_vector @@ to_tsquery('simple', ${terms.join(' & ')})` : Prisma.sql`FALSE`);
    }
    if (category) where.push(Prisma.sql`c.slug = ${category}`);
    if (author) where.push(Prisma.sql`w.slug = ${author}`);
    if (tag) where.push(Prisma.sql`EXISTS (SELECT 1 FROM article_tags x JOIN tags t ON t.id = x.tag_id WHERE x.article_id = a.id AND t.slug = ${tag})`);
    return this.db.page<ArticleCard>(Prisma.sql`SELECT ${cardColumns} FROM ${cardSource} WHERE ${Prisma.join(where, ' AND ')} ORDER BY ${order}`, queryInteger(query.page, 'page', 1), 9);
  }

  async details(slug: string) {
    const [article] = await this.db.$queryRaw<(ArticleCard & { category_slug: string })[]>`SELECT ${cardColumns}, a.body, a.author_id, w.position AS author_position, w.bio AS author_bio FROM ${cardSource} WHERE a.slug = ${slug} AND a.status = 'published'`;
    if (!article) throw new HttpError(404, 'Статтю не знайдено');
    const [tags, related] = await Promise.all([
      this.db.$queryRaw`SELECT t.name, t.slug FROM tags t JOIN article_tags x ON x.tag_id = t.id WHERE x.article_id = ${article.id} ORDER BY t.name`,
      this.db.$queryRaw`SELECT ${cardColumns} FROM ${cardSource} WHERE a.status = 'published' AND a.id <> ${article.id}
        ORDER BY (SELECT COUNT(*) FROM article_tags x JOIN article_tags y ON y.tag_id = x.tag_id AND y.article_id = ${article.id} WHERE x.article_id = a.id) DESC, (c.slug = ${article.category_slug}) DESC, a.published_at DESC LIMIT 3`,
    ]);
    return { ...article, tags, related };
  }

  async view(slug: string, visitor: string | undefined) {
    if (!visitor || !/^[a-f0-9]{48}$/.test(visitor)) throw new HttpError(400, 'Відвідувача не визначено');
    const hash = createHash('sha256').update(visitor).digest('hex');
    const added = await this.db.$executeRaw`INSERT INTO article_views(article_id, visitor_hash) SELECT id, ${hash} FROM articles WHERE slug = ${slug} AND status = 'published' ON CONFLICT DO NOTHING`;
    return { counted: added === 1 };
  }
}

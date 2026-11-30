import { Inject, Injectable } from '@nestjs/common';
import { date, HttpError, object } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AnalyticsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  async report(input: unknown) {
    const query = object(input);
    const from = date(query.from, 'from');
    const to = date(query.to, 'to');
    const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
    if (days < 1 || days > 366) throw new HttpError(400, 'Перевірте період', { to: 'Період від 1 до 366 днів' });
    const [totals, daily, articles, categories, authors, tags] = await Promise.all([
      this.db.$queryRaw<unknown[]>`SELECT
        (SELECT COUNT(*)::INT FROM article_views WHERE viewed_on BETWEEN ${from}::DATE AND ${to}::DATE) AS views,
        (SELECT COUNT(*)::INT FROM article_views WHERE viewed_on BETWEEN ${from}::DATE - ${days}::INT AND ${from}::DATE - 1) AS previous_views,
        (SELECT COUNT(*)::INT FROM articles WHERE published_at IS NOT NULL AND (published_at AT TIME ZONE 'Europe/Kyiv')::DATE BETWEEN ${from}::DATE AND ${to}::DATE) AS published,
        (SELECT COUNT(*)::INT FROM comments WHERE status = 'approved' AND (created_at AT TIME ZONE 'Europe/Kyiv')::DATE BETWEEN ${from}::DATE AND ${to}::DATE) AS comments`,
      this.db.$queryRaw`SELECT to_char(d, 'YYYY-MM-DD') AS day, COUNT(v.id)::INT AS views
        FROM generate_series(${from}::DATE, ${to}::DATE, INTERVAL '1 day') d LEFT JOIN article_views v ON v.viewed_on = d::DATE GROUP BY d ORDER BY d`,
      this.db.$queryRaw`SELECT a.id, a.slug, a.title, c.name AS category, w.full_name AS author, COUNT(v.id)::INT AS views,
        (SELECT COUNT(*)::INT FROM comments m WHERE m.article_id = a.id AND m.status = 'approved' AND (m.created_at AT TIME ZONE 'Europe/Kyiv')::DATE BETWEEN ${from}::DATE AND ${to}::DATE) AS comments
        FROM articles a JOIN categories c ON c.id = a.category_id JOIN authors w ON w.id = a.author_id
        JOIN article_views v ON v.article_id = a.id AND v.viewed_on BETWEEN ${from}::DATE AND ${to}::DATE
        GROUP BY a.id, c.name, w.full_name ORDER BY views DESC, a.id LIMIT 10`,
      this.db.$queryRaw`SELECT c.name, c.hue, COUNT(v.id)::INT AS views FROM categories c LEFT JOIN articles a ON a.category_id = c.id
        LEFT JOIN article_views v ON v.article_id = a.id AND v.viewed_on BETWEEN ${from}::DATE AND ${to}::DATE GROUP BY c.id ORDER BY views DESC`,
      this.db.$queryRaw`SELECT w.full_name AS name, COUNT(v.id)::INT AS views, COUNT(DISTINCT a.id)::INT AS articles FROM authors w JOIN articles a ON a.author_id = w.id
        JOIN article_views v ON v.article_id = a.id AND v.viewed_on BETWEEN ${from}::DATE AND ${to}::DATE GROUP BY w.id ORDER BY views DESC LIMIT 8`,
      this.db.$queryRaw`SELECT t.name, COUNT(v.id)::INT AS views FROM tags t JOIN article_tags x ON x.tag_id = t.id
        JOIN article_views v ON v.article_id = x.article_id AND v.viewed_on BETWEEN ${from}::DATE AND ${to}::DATE GROUP BY t.id ORDER BY views DESC LIMIT 8`,
    ]);
    return { totals: totals[0], daily, articles, categories, authors, tags };
  }
}

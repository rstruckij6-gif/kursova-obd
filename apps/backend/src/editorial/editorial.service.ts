import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.service.js';
import { cardColumns, cardSource, likePattern } from '../articles/articles.service.js';
import { articleStatus, date, flag, HttpError, integer, object, optional, queryInteger, slug, text } from '../common/validation.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Transaction = Prisma.TransactionClient;
const manageSorts: Record<string, Prisma.Sql> = {
  updated: Prisma.sql`a.updated_at DESC, a.id DESC`,
  title: Prisma.sql`a.title, a.id`,
  views: Prisma.sql`a.views_count DESC, a.id DESC`,
};

@Injectable()
export class EditorialService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  private scope(user: AuthUser) {
    return user.role === 'admin' ? Prisma.sql`TRUE` : Prisma.sql`a.author_id = ${user.author_id ?? 0}`;
  }
  private as<T>(user: AuthUser, work: (tx: Transaction) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${String(user.id)}, TRUE)`;
      return work(tx);
    });
  }
  private async owned(user: AuthUser, id: number) {
    const article = await this.db.article.findFirst({
      where: { id, ...(user.role === 'admin' ? {} : { author_id: user.author_id ?? 0 }) },
      include: { tags: true, cover: true },
    });
    if (!article) throw new HttpError(404, 'Статтю не знайдено');
    return article;
  }

  async overview(user: AuthUser) {
    const scope = this.scope(user);
    const [statuses, daily, recent, upcoming, pending] = await Promise.all([
      this.db.$queryRaw`SELECT a.status, COUNT(*)::INT AS total FROM articles a WHERE ${scope} GROUP BY a.status`,
      this.db.$queryRaw`SELECT to_char(d, 'YYYY-MM-DD') AS day, COUNT(v.id)::INT AS views
        FROM generate_series((CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Kyiv')::DATE - 29, (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Kyiv')::DATE, INTERVAL '1 day') d
        LEFT JOIN (SELECT v.id, v.viewed_on FROM article_views v JOIN articles a ON a.id = v.article_id WHERE ${scope}) v ON v.viewed_on = d::DATE
        GROUP BY d ORDER BY d`,
      this.db.$queryRaw`SELECT h.id, h.old_status, h.new_status, h.changed_at, a.id AS article_id, a.title, u.display_name
        FROM article_status_history h JOIN articles a ON a.id = h.article_id LEFT JOIN users u ON u.id = h.changed_by
        WHERE ${scope} ORDER BY h.changed_at DESC, h.id DESC LIMIT 7`,
      this.db.$queryRaw`SELECT a.id, a.title, a.scheduled_at, w.full_name AS author FROM articles a JOIN authors w ON w.id = a.author_id
        WHERE a.status = 'scheduled' AND ${scope} ORDER BY a.scheduled_at LIMIT 5`,
      user.role === 'admin' ? this.db.comment.count({ where: { status: 'pending' } }) : 0,
    ]);
    return { statuses, daily, recent, upcoming, pending };
  }

  list(input: unknown, user: AuthUser) {
    const query = object(input);
    const q = optional(query.q, 'q', 100);
    const where = [this.scope(user)];
    if (query.status) where.push(Prisma.sql`a.status = ${articleStatus(query.status)}`);
    if (q) where.push(Prisma.sql`a.title COLLATE pg_c_utf8 ILIKE ${likePattern(q)}`);
    const order = manageSorts[optional(query.sort, 'sort', 20) || 'updated'];
    if (!order) throw new HttpError(400, 'Оберіть сортування');
    return this.db.page(
      Prisma.sql`SELECT ${cardColumns}, a.status, a.scheduled_at, a.updated_at FROM ${cardSource} WHERE ${Prisma.join(where, ' AND ')} ORDER BY ${order}`,
      queryInteger(query.page, 'page', 1),
      12,
    );
  }

  async details(id: number, user: AuthUser) {
    const { tags, ...article } = await this.owned(user, id);
    const revisions = await this.db.$queryRaw`SELECT r.id, r.title, r.lead, r.body, r.saved_at, u.display_name FROM article_revisions r LEFT JOIN users u ON u.id = r.saved_by WHERE r.article_id = ${id} ORDER BY r.saved_at DESC, r.id DESC LIMIT 15`;
    const history = await this.db.$queryRaw`SELECT h.id, h.old_status, h.new_status, h.changed_at, u.display_name
      FROM article_status_history h LEFT JOIN users u ON u.id = h.changed_by WHERE h.article_id = ${id} ORDER BY h.changed_at DESC, h.id DESC`;
    return { ...article, tag_ids: tags.map((tag) => tag.tag_id), history, revisions };
  }

  private fields(input: unknown, user: AuthUser) {
    const body = object(input);
    if (!Array.isArray(body.tag_ids) || body.tag_ids.length > 8) throw new HttpError(400, 'Перевірте теги', { tag_ids: 'Не більше 8 тегів' });
    const author_id = user.role === 'admin' ? integer(body.author_id, 'author_id') : user.author_id;
    if (!author_id) throw new HttpError(403, "До облікового запису не прив'язано автора");
    return {
      tagIds: [...new Set(body.tag_ids.map((id) => integer(id, 'tag_ids')))],
      data: {
        title: text(body.title, 'title', 160, 3),
        slug: slug(body.slug),
        lead: text(body.lead, 'lead', 400, 0),
        body: text(body.body, 'body', 60000, 0),
        category_id: integer(body.category_id, 'category_id'),
        author_id,
        cover_seed: integer(body.cover_seed, 'cover_seed', 1),
        cover_id: body.cover_id === null || body.cover_id === undefined ? null : integer(body.cover_id, 'cover_id'),
        ...(user.role === 'admin' ? { is_featured: flag(body.is_featured, 'is_featured') } : {}),
      },
    };
  }

  create(input: unknown, user: AuthUser) {
    const { tagIds, data } = this.fields(input, user);
    return this.as(user, (tx) => tx.article.create({ data: { ...data, tags: { create: tagIds.map((tag_id) => ({ tag_id })) } }, select: { id: true } }));
  }

  async update(id: number, input: unknown, user: AuthUser) {
    const current = await this.owned(user, id);
    if (user.role !== 'admin' && current.status !== 'draft') throw new HttpError(403, 'Автор може змінювати лише чернетку');
    const version = integer(object(input).version, 'version');
    const { tagIds, data } = this.fields(input, user);
    return this.as(user, async (tx) => {
      const result = await tx.article.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
      if (!result.count) throw new HttpError(409, 'Статтю вже змінили. Оновіть сторінку, щоб побачити нову версію');
      await tx.articleTag.deleteMany({ where: { article_id: id } });
      if (tagIds.length) await tx.articleTag.createMany({ data: tagIds.map((tag_id) => ({ article_id: id, tag_id })) });
      return { id, version: version + 1 };
    });
  }

  async changeStatus(id: number, input: unknown, user: AuthUser) {
    const current = await this.owned(user, id);
    const body = object(input);
    const status = articleStatus(body.status);
    const version = integer(body.version, 'version');
    if (user.role !== 'admin' && !((current.status === 'draft' && status === 'review') || (current.status === 'review' && status === 'draft')))
      throw new HttpError(403, 'Автор може лише надіслати матеріал на перевірку або повернути його в чернетки');
    if (status !== 'draft' && status !== 'archived' && (current.lead.trim().length < 10 || current.body.trim().length < 50))
      throw new HttpError(400, 'Заповніть матеріал перед зміною статусу', { lead: 'Щонайменше 10 символів', body: 'Щонайменше 50 символів' });
    let scheduled_at: Date | null = null;
    if (status === 'scheduled') {
      scheduled_at = new Date(text(body.scheduled_at, 'scheduled_at', 40));
      if (!Number.isFinite(scheduled_at.getTime()) || scheduled_at.getTime() <= Date.now())
        throw new HttpError(400, 'Перевірте час публікації', { scheduled_at: 'Оберіть час у майбутньому' });
    }
    return this.as(user, async (tx) => {
      const result = await tx.article.updateMany({ where: { id, version }, data: { status, scheduled_at, version: { increment: 1 } } });
      if (!result.count) throw new HttpError(409, 'Статтю вже змінили. Оновіть сторінку, щоб побачити нову версію');
      return { id, status };
    });
  }

  async remove(id: number, user: AuthUser) {
    const current = await this.owned(user, id);
    if (current.status !== 'draft') throw new HttpError(409, 'Видалити можна лише чернетку');
    await this.db.article.delete({ where: { id } });
    return { ok: true };
  }

  calendar(input: unknown, user: AuthUser) {
    const month = date(`${text(object(input).month, 'month', 7, 7)}-01`, 'month');
    return this.db.$queryRaw`SELECT a.id, a.title, a.status, c.hue, COALESCE(a.scheduled_at, a.published_at) AS at,
      to_char(COALESCE(a.scheduled_at, a.published_at) AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD') AS day
      FROM articles a JOIN categories c ON c.id = a.category_id
      WHERE a.status IN ('scheduled', 'published') AND ${this.scope(user)}
      AND date_trunc('month', COALESCE(a.scheduled_at, a.published_at) AT TIME ZONE 'Europe/Kyiv') = ${month}::DATE ORDER BY at`;
  }
}

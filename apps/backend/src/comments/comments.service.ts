import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.service.js';
import { commentStatus, HttpError, integer, object, optional, queryInteger, text } from '../common/validation.js';
import { likePattern } from '../articles/articles.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { SecurityService } from '../auth/security.service.js';
import { MailService } from '../platform/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class CommentsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(SecurityService) private readonly security: SecurityService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}
  private async notifyReplies(ids: number[]) {
    const rows = await this.db.$queryRaw<{ email: string; author: string; title: string; slug: string }[]>`
      WITH fresh AS (UPDATE comments SET reply_notified = TRUE WHERE id = ANY(${ids}) AND status = 'approved' AND NOT reply_notified RETURNING parent_id, user_id, article_id)
      SELECT u.email, w.display_name AS author, a.title, a.slug FROM fresh f JOIN comments p ON p.id = f.parent_id JOIN users u ON u.id = p.user_id
      JOIN users w ON w.id = f.user_id JOIN articles a ON a.id = f.article_id LEFT JOIN notification_settings n ON n.user_id = u.id
      WHERE p.user_id <> f.user_id AND u.email_verified_at IS NOT NULL AND NOT u.is_blocked AND COALESCE(n.replies, TRUE)`;
    for (const row of rows)
      await this.security.notify(row.email, 'Нова відповідь на ваш коментар', `${row.author} відповідає вам під матеріалом «${row.title}»: ${this.mail.link(`/article/${row.slug}`)}`);
  }

  thread(slug: string, userId: number) {
    return this.db.$queryRaw`SELECT m.id, m.parent_id, m.body, m.status, m.created_at, u.display_name, u.role,
      (SELECT COUNT(*)::INT FROM comment_likes l WHERE l.comment_id = m.id) AS likes,
      EXISTS (SELECT 1 FROM comment_likes l WHERE l.comment_id = m.id AND l.user_id = ${userId}) AS liked FROM comments m
      JOIN articles a ON a.id = m.article_id JOIN users u ON u.id = m.user_id
      WHERE a.slug = ${slug} AND a.status = 'published' AND (m.status = 'approved' OR (m.status = 'pending' AND m.user_id = ${userId}))
      ORDER BY m.created_at, m.id`;
  }

  async create(slug: string, input: unknown, user: AuthUser) {
    const body = object(input);
    const content = text(body.body, 'body', 2000, 2);
    const parent_id = body.parent_id === undefined || body.parent_id === null ? null : integer(body.parent_id, 'parent_id');
    const article = await this.db.article.findFirst({ where: { slug, status: 'published' }, select: { id: true } });
    if (!article) throw new HttpError(404, 'Статтю не знайдено');
    const trusted = user.role === 'admin';
    const created = await this.db.comment.create({
      data: {
        article_id: article.id,
        parent_id,
        user_id: user.id,
        body: content,
        ...(trusted ? { status: 'approved', moderated_by: user.id, moderated_at: new Date() } : {}),
      },
      select: { id: true, status: true },
    });
    if (trusted && parent_id) await this.notifyReplies([created.id]);
    return created;
  }

  async queue(input: unknown) {
    const query = object(input);
    const reported = query.status === 'reported';
    const status = reported ? 'approved' : commentStatus(query.status || 'pending');
    const extra = reported ? Prisma.sql`AND EXISTS (SELECT 1 FROM comment_reports p WHERE p.comment_id = m.id)` : Prisma.empty;
    const q = optional(query.q, 'q', 100);
    const search = q ? Prisma.sql`AND (m.body COLLATE pg_c_utf8 ILIKE ${likePattern(q)} OR u.display_name COLLATE pg_c_utf8 ILIKE ${likePattern(q)} OR a.title COLLATE pg_c_utf8 ILIKE ${likePattern(q)})` : Prisma.empty;
    const [page, counts, reports] = await Promise.all([
      this.db.page(
        Prisma.sql`SELECT m.id, m.body, m.status, m.created_at, m.parent_id, u.display_name, u.email, a.title, a.slug, r.display_name AS moderator,
          (SELECT string_agg(p.reason, '; ') FROM comment_reports p WHERE p.comment_id = m.id) AS reports
          FROM comments m JOIN users u ON u.id = m.user_id JOIN articles a ON a.id = m.article_id LEFT JOIN users r ON r.id = m.moderated_by
          WHERE m.status = ${status} ${extra} ${search} ORDER BY m.created_at DESC, m.id DESC`,
        queryInteger(query.page, 'page', 1),
        10,
      ),
      this.db.comment.groupBy({ by: ['status'], _count: { _all: true } }),
      this.db.$queryRaw<{ total: number }[]>`SELECT COUNT(DISTINCT p.comment_id)::INT AS total FROM comment_reports p JOIN comments c ON c.id = p.comment_id AND c.status = 'approved'`,
    ]);
    return { ...page, counts: { ...Object.fromEntries(counts.map((row) => [row.status, row._count._all])), reported: reports[0]?.total ?? 0 } };
  }

  async moderate(input: unknown, user: AuthUser) {
    const body = object(input);
    const status = commentStatus(body.status);
    if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 100) throw new HttpError(400, 'Оберіть від 1 до 100 коментарів');
    const ids = body.ids.map((id) => integer(id, 'ids'));
    const pending = status === 'pending';
    const result = await this.db.comment.updateMany({
      where: { id: { in: ids } },
      data: { status, moderated_by: pending ? null : user.id, moderated_at: pending ? null : new Date() },
    });
    if (status === 'approved') await this.db.$executeRaw`DELETE FROM comment_reports WHERE comment_id = ANY(${ids})`;
    if (status === 'approved') await this.notifyReplies(ids);
    return { updated: result.count };
  }
}

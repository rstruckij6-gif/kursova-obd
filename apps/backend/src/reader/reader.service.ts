import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { cardColumns, cardSource } from '../articles/articles.service.js';
import { emailAddress, type AuthUser } from '../auth/auth.service.js';
import { HttpError, integer, object, text } from '../common/validation.js';
import { MailService } from '../platform/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
@Injectable()
export class ReaderService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}
  async state(user: AuthUser) {
    const [bookmarks, follows] = await Promise.all([
      this.db.$queryRaw<{ article_id: number }[]>`SELECT article_id FROM bookmarks WHERE user_id = ${user.id}`,
      this.db.$queryRaw<{ author_id: number | null; category_id: number | null }[]>`SELECT author_id, category_id FROM follows WHERE user_id = ${user.id}`,
    ]);
    return {
      bookmarks: bookmarks.map((item) => item.article_id),
      authors: follows.flatMap((item) => item.author_id ?? []),
      categories: follows.flatMap((item) => item.category_id ?? []),
    };
  }
  async library(user: AuthUser) {
    const [saved, history, feed, recommended] = await Promise.all([
      this.db.$queryRaw`SELECT ${cardColumns} FROM ${cardSource} JOIN bookmarks b ON b.article_id = a.id WHERE b.user_id = ${user.id} AND a.status = 'published' ORDER BY b.created_at DESC LIMIT 60`,
      this.db.$queryRaw`SELECT ${cardColumns}, h.read_at FROM ${cardSource} JOIN reading_history h ON h.article_id = a.id WHERE h.user_id = ${user.id} AND a.status = 'published' ORDER BY h.read_at DESC LIMIT 30`,
      this.db.$queryRaw`SELECT ${cardColumns} FROM ${cardSource} WHERE a.status = 'published' AND EXISTS (SELECT 1 FROM follows f WHERE f.user_id = ${user.id} AND (f.author_id = a.author_id OR f.category_id = a.category_id))
        AND NOT EXISTS (SELECT 1 FROM reading_history h WHERE h.user_id = ${user.id} AND h.article_id = a.id) ORDER BY a.published_at DESC LIMIT 12`,
      this.recommended(user),
    ]);
    return { saved, history, feed, recommended };
  }
  private recommended(user: AuthUser) {
    return this.db.$queryRaw`
      WITH signals AS (
        SELECT article_id, SUM(weight) AS weight FROM (
          SELECT article_id, 3::NUMERIC AS weight FROM bookmarks WHERE user_id = ${user.id}
          UNION ALL SELECT article_id, 2 FROM comments WHERE user_id = ${user.id} AND status = 'approved'
          UNION ALL SELECT article_id, CASE WHEN read_at > CURRENT_TIMESTAMP - INTERVAL '30 days' THEN 1 ELSE 0.4 END FROM reading_history WHERE user_id = ${user.id}
        ) actions GROUP BY article_id
      ),
      tag_interest AS (
        SELECT x.tag_id, SUM(s.weight) / MAX(SUM(s.weight)) OVER () AS share FROM signals s JOIN article_tags x ON x.article_id = s.article_id GROUP BY x.tag_id
      ),
      category_interest AS (
        SELECT b.category_id, SUM(s.weight) / MAX(SUM(s.weight)) OVER () AS share FROM signals s JOIN articles b ON b.id = s.article_id GROUP BY b.category_id
      ),
      author_interest AS (
        SELECT b.author_id, SUM(s.weight) / MAX(SUM(s.weight)) OVER () AS share FROM signals s JOIN articles b ON b.id = s.article_id GROUP BY b.author_id
      ),
      scored AS (
        SELECT a.id, a.category_id, t.name AS tag, COALESCE(t.share, 0) AS tag_share, COALESCE(ci.share, 0) AS category_share, COALESCE(ai.share, 0) AS author_share, p.week_views,
          COALESCE(t.average, 0) * 3 + COALESCE(ci.share, 0) * 2 + COALESCE(ai.share, 0) * 1.5
            + p.popularity / GREATEST(MAX(p.popularity) OVER (), 1) + CASE WHEN a.published_at > CURRENT_TIMESTAMP - INTERVAL '7 days' THEN 0.5 ELSE 0 END AS score
        FROM articles a JOIN article_popularity p ON p.id = a.id
        LEFT JOIN category_interest ci ON ci.category_id = a.category_id
        LEFT JOIN author_interest ai ON ai.author_id = a.author_id
        LEFT JOIN LATERAL (
          SELECT (array_agg(g.name ORDER BY i.share DESC, g.name))[1] AS name, MAX(i.share) AS share, AVG(i.share) AS average
          FROM article_tags x JOIN tag_interest i ON i.tag_id = x.tag_id JOIN tags g ON g.id = x.tag_id WHERE x.article_id = a.id
        ) t ON TRUE
        WHERE a.status = 'published' AND a.author_id IS DISTINCT FROM ${user.author_id}::INT
          AND NOT EXISTS (SELECT 1 FROM reading_history h WHERE h.user_id = ${user.id} AND h.article_id = a.id)
          AND NOT EXISTS (SELECT 1 FROM bookmarks b WHERE b.user_id = ${user.id} AND b.article_id = a.id)
          AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.user_id = ${user.id} AND (f.author_id = a.author_id OR f.category_id = a.category_id))
      ),
      varied AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY category_id ORDER BY score DESC, id DESC) AS place FROM scored
      )
      SELECT ${cardColumns}, CASE
          WHEN r.tag_share >= 0.3 THEN 'Вас цікавить тема «' || r.tag || '»'
          WHEN r.category_share >= 0.3 THEN 'Ви читаєте рубрику «' || c.name || '»'
          WHEN r.author_share >= 0.3 THEN 'Ви читаєте автора: ' || w.full_name
          WHEN r.week_views > 0 THEN 'Популярне цього тижня'
          ELSE 'Вибір із архіву' END AS reason
      FROM ${cardSource} JOIN varied r ON r.id = a.id WHERE r.place <= 3 ORDER BY r.score DESC, a.id DESC LIMIT 9`;
  }
  async bookmark(user: AuthUser, input: unknown) {
    const body = object(input);
    const id = integer(body.article_id, 'article_id');
    if (body.on === true)
      await this.db.$executeRaw`INSERT INTO bookmarks(user_id, article_id) SELECT ${user.id}, id FROM articles WHERE id = ${id} AND status = 'published' ON CONFLICT DO NOTHING`;
    else await this.db.$executeRaw`DELETE FROM bookmarks WHERE user_id = ${user.id} AND article_id = ${id}`;
    return { ok: true };
  }
  async follow(user: AuthUser, input: unknown) {
    const body = object(input);
    const id = integer(body.id, 'id');
    const on = body.on === true;
    if (body.kind === 'author') {
      if (on) await this.db.$executeRaw`INSERT INTO follows(user_id, author_id) VALUES (${user.id}, ${id}) ON CONFLICT DO NOTHING`;
      else await this.db.$executeRaw`DELETE FROM follows WHERE user_id = ${user.id} AND author_id = ${id}`;
    } else if (body.kind === 'category') {
      if (on) await this.db.$executeRaw`INSERT INTO follows(user_id, category_id) VALUES (${user.id}, ${id}) ON CONFLICT DO NOTHING`;
      else await this.db.$executeRaw`DELETE FROM follows WHERE user_id = ${user.id} AND category_id = ${id}`;
    } else throw new HttpError(400, 'Невідомий тип підписки');
    return { ok: true };
  }
  async read(user: AuthUser, slug: string) {
    await this.db.$executeRaw`INSERT INTO reading_history(user_id, article_id) SELECT ${user.id}, id FROM articles WHERE slug = ${slug} AND status = 'published'
      ON CONFLICT (user_id, article_id) DO UPDATE SET read_at = CURRENT_TIMESTAMP`;
  }
  async clearHistory(user: AuthUser) {
    await this.db.$executeRaw`DELETE FROM reading_history WHERE user_id = ${user.id}`;
    return { ok: true };
  }
  async like(user: AuthUser, id: number, input: unknown) {
    if (object(input).on === true)
      await this.db.$executeRaw`INSERT INTO comment_likes(user_id, comment_id) SELECT ${user.id}, id FROM comments WHERE id = ${id} AND status = 'approved' ON CONFLICT DO NOTHING`;
    else await this.db.$executeRaw`DELETE FROM comment_likes WHERE user_id = ${user.id} AND comment_id = ${id}`;
    return { ok: true };
  }
  async report(user: AuthUser, id: number, input: unknown) {
    const reason = text(object(input).reason, 'reason', 300, 3);
    await this.db.$executeRaw`INSERT INTO comment_reports(user_id, comment_id, reason) SELECT ${user.id}, id, ${reason} FROM comments WHERE id = ${id} AND status = 'approved' AND user_id <> ${user.id} ON CONFLICT DO NOTHING`;
    return { ok: true };
  }
  async subscribe(input: unknown) {
    const email = emailAddress(object(input).email);
    const token = randomBytes(32).toString('base64url');
    const rows = await this.db.$queryRaw<{ id: number }[]>`INSERT INTO newsletter_subscribers(email, token_hash) VALUES (${email}, ${digest(token)})
      ON CONFLICT (email) DO UPDATE SET token_hash = EXCLUDED.token_hash WHERE newsletter_subscribers.confirmed_at IS NULL RETURNING id`;
    if (rows.length)
      await this.mail.send(email, 'Підтвердьте підписку на «Контур»', `Підтвердити: ${this.mail.link(`/newsletter?token=${token}`)}\nВідписатися: ${this.mail.link(`/newsletter?token=${token}&stop=1`)}`);
    return { ok: true };
  }
  async newsletter(input: unknown) {
    const body = object(input);
    const hash = digest(text(body.token, 'token', 100));
    const changed = body.stop === true
      ? await this.db.$executeRaw`DELETE FROM newsletter_subscribers WHERE token_hash = ${hash}`
      : await this.db.$executeRaw`UPDATE newsletter_subscribers SET confirmed_at = COALESCE(confirmed_at, CURRENT_TIMESTAMP) WHERE token_hash = ${hash}`;
    if (!changed) throw new HttpError(404, 'Посилання більше не діє');
    return { ok: true };
  }
}

import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { AuthService, emailAddress, type AuthUser } from '../auth/auth.service.js';
import { SecurityService } from '../auth/security.service.js';
import { flag, HttpError, object, queryInteger, text } from '../common/validation.js';
import { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../platform/mail.service.js';
import { PLATFORM, type PlatformOptions } from '../platform/options.js';
import { PrismaService } from '../prisma/prisma.service.js';

const graceDays = 14;
const personalTables = ['security_events', 'account_tokens', 'recovery_codes', 'password_resets', 'notification_settings', 'bookmarks', 'reading_history', 'follows', 'comment_likes', 'comment_reports'];

@Injectable()
export class AccountService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SecurityService) private readonly security: SecurityService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(PLATFORM) private readonly options: PlatformOptions,
  ) {}
  async onModuleInit() {
    await this.maintain();
    this.timer = setInterval(() => void this.maintain(), 60 * 60 * 1000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async overview(user: AuthUser) {
    const [account, settings, codes, pending] = await Promise.all([
      this.db.user.findUniqueOrThrow({ where: { id: user.id }, select: { created_at: true, password_changed_at: true } }),
      this.db.$queryRaw<{ new_device: boolean; replies: boolean }[]>`SELECT new_device, replies FROM notification_settings WHERE user_id = ${user.id}`,
      this.db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::INT AS total FROM recovery_codes WHERE user_id = ${user.id} AND used_at IS NULL`,
      this.db.$queryRaw<{ payload: string }[]>`SELECT payload FROM account_tokens WHERE user_id = ${user.id} AND kind = 'email' AND payload <> ${user.email} AND expires_at > CURRENT_TIMESTAMP`,
    ]);
    return { ...account, notifications: settings[0] ?? { new_device: true, replies: true }, recovery_codes: codes[0]?.total ?? 0, pending_email: pending[0]?.payload ?? null };
  }
  async avatar(data: Buffer, user: AuthUser) {
    const image = sharp(data, { limitInputPixels: 50000000, failOn: 'error' }).rotate();
    const info = await image.metadata().catch(() => null);
    if (!['jpeg', 'png', 'webp', 'avif', 'heif'].includes(info?.format ?? '')) throw new HttpError(400, 'Файл не є зображенням JPEG, PNG, WebP або AVIF');
    const body = await image.resize(256, 256, { fit: 'cover' }).webp({ quality: 82 }).toBuffer().catch(() => { throw new HttpError(400, 'Не вдалося прочитати зображення'); });
    const avatar_key = `avatar-${randomBytes(12).toString('hex')}`;
    await writeFile(this.avatarFile(avatar_key), body);
    await this.db.user.update({ where: { id: user.id }, data: { avatar_key } });
    await this.dropAvatar(user.avatar_key);
    return { avatar_key };
  }
  async removeAvatar(user: AuthUser) {
    await this.db.user.update({ where: { id: user.id }, data: { avatar_key: null } });
    await this.dropAvatar(user.avatar_key);
    return { ok: true };
  }
  private avatarFile(key: string) {
    return path.join(this.options.mediaRoot, `${key}-256.webp`);
  }
  private async dropAvatar(key: string | null) {
    if (key) await rm(this.avatarFile(key), { force: true }).catch(() => undefined);
  }
  async resend(user: AuthUser) {
    if (user.email_verified) throw new HttpError(409, 'Пошту вже підтверджено');
    await this.auth.sendVerification(user.id, user.email);
    return { ok: true };
  }
  async changeEmail(input: unknown, user: AuthUser, request: FastifyRequest) {
    const email = emailAddress(object(input).email);
    if (email === user.email) throw new HttpError(400, 'Це ваша поточна пошта', { email: 'Вкажіть іншу адресу' });
    if (await this.db.user.findUnique({ where: { email } })) throw new HttpError(409, 'Ця пошта вже зайнята', { email: 'Вкажіть іншу адресу' });
    await this.auth.sendVerification(user.id, email);
    await this.security.record(user.id, 'email_change_requested', request);
    await this.security.notify(user.email, 'Запит на зміну пошти', `Хтось просить змінити пошту вашого акаунта. Якщо це не ви, змініть пароль: ${this.mail.link('/settings/security')}`);
    return { ok: true };
  }
  setupMfa(user: AuthUser) {
    return this.security.prepareTotp(user.id, user.email);
  }
  async enableMfa(input: unknown, user: AuthUser, request: FastifyRequest) {
    const codes = await this.security.enableTotp(user.id, text(object(input).code, 'code', 10).replace(/\s/g, ''));
    await this.auth.closeOthers(user, request);
    await this.security.record(user.id, 'mfa_enabled', request);
    await this.security.notify(user.email, 'Двофакторний вхід увімкнено', 'Тепер для входу потрібен код із застосунку. Інші сеанси закрито.');
    return { codes };
  }
  async renewCodes(user: AuthUser, request: FastifyRequest) {
    if (!user.mfa_enabled) throw new HttpError(409, 'Спершу ввімкніть двофакторний вхід');
    const codes = await this.security.recoveryCodes(user.id);
    await this.security.record(user.id, 'recovery_codes_renewed', request);
    return { codes };
  }
  async disableMfa(user: AuthUser, request: FastifyRequest) {
    await this.security.disableTotp(user.id);
    await this.security.record(user.id, 'mfa_disabled', request);
    await this.security.notify(user.email, 'Двофакторний вхід вимкнено', 'Для входу знову достатньо пароля. Якщо це були не ви, змініть пароль.');
    return { ok: true };
  }
  events(input: unknown, userId: number) {
    return this.db.page(
      Prisma.sql`SELECT e.id, e.kind, e.ip, e.user_agent, e.details, e.created_at, (e.actor_id IS NOT NULL) AS by_staff FROM security_events e WHERE e.user_id = ${userId} ORDER BY e.id DESC`,
      queryInteger(object(input).page, 'page', 1),
      20,
    );
  }
  async notifications(input: unknown, user: AuthUser) {
    const body = object(input);
    const new_device = flag(body.new_device, 'new_device'), replies = flag(body.replies, 'replies');
    await this.db.$executeRaw`INSERT INTO notification_settings(user_id, new_device, replies) VALUES (${user.id}, ${new_device}, ${replies})
      ON CONFLICT (user_id) DO UPDATE SET new_device = EXCLUDED.new_device, replies = EXCLUDED.replies`;
    return { new_device, replies };
  }
  async export(user: AuthUser, request: FastifyRequest) {
    const id = user.id;
    const [overview, sessions, events, comments, bookmarks, history, follows, likes, reports] = await Promise.all([
      this.overview(user),
      this.auth.sessions(user, request),
      this.db.$queryRaw`SELECT kind, ip, user_agent, details, created_at FROM security_events WHERE user_id = ${id} ORDER BY id`,
      this.db.$queryRaw`SELECT a.title AS article, c.body, c.status, c.created_at FROM comments c JOIN articles a ON a.id = c.article_id WHERE c.user_id = ${id} ORDER BY c.id`,
      this.db.$queryRaw`SELECT a.title, a.slug, b.created_at FROM bookmarks b JOIN articles a ON a.id = b.article_id WHERE b.user_id = ${id}`,
      this.db.$queryRaw`SELECT a.title, a.slug, h.read_at FROM reading_history h JOIN articles a ON a.id = h.article_id WHERE h.user_id = ${id}`,
      this.db.$queryRaw`SELECT w.full_name AS author, c.name AS category FROM follows f LEFT JOIN authors w ON w.id = f.author_id LEFT JOIN categories c ON c.id = f.category_id WHERE f.user_id = ${id}`,
      this.db.$queryRaw`SELECT comment_id FROM comment_likes WHERE user_id = ${id}`,
      this.db.$queryRaw`SELECT comment_id, reason, created_at FROM comment_reports WHERE user_id = ${id}`,
    ]);
    await this.security.record(id, 'data_exported', request);
    return { exported_at: new Date(), profile: { ...user, ...overview }, sessions, events, comments, bookmarks, history, follows, likes, reports };
  }
  async scheduleDeletion(user: AuthUser, request: FastifyRequest) {
    if (user.role === 'admin' && !(await this.db.user.count({ where: { id: { not: user.id }, role: 'admin', is_blocked: false, deletion_at: null } })))
      throw new HttpError(409, 'Ви останній редактор. Спершу передайте роль іншій людині');
    const deletion_at = new Date(Date.now() + graceDays * 86400000);
    await this.db.user.update({ where: { id: user.id }, data: { deletion_at } });
    await this.auth.closeOthers(user, request);
    await this.security.record(user.id, 'deletion_scheduled', request);
    await this.security.notify(user.email, 'Акаунт буде видалено', `Через ${graceDays} днів акаунт буде знеособлено. Скасувати: ${this.mail.link('/settings/data')}`);
    return { deletion_at };
  }
  async cancelDeletion(user: AuthUser, request: FastifyRequest) {
    const result = await this.db.user.updateMany({ where: { id: user.id, deletion_at: { not: null }, deleted_at: null }, data: { deletion_at: null } });
    if (result.count) await this.security.record(user.id, 'deletion_cancelled', request);
    return { ok: true };
  }
  async maintain() {
    try {
      await this.db.$executeRaw`DELETE FROM login_attempts WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '1 day'`;
      await this.db.$executeRaw`DELETE FROM security_events WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '180 days'`;
      await this.db.$executeRaw`DELETE FROM account_tokens WHERE expires_at <= CURRENT_TIMESTAMP`;
      const due = await this.db.user.findMany({ where: { deletion_at: { lte: new Date() }, deleted_at: null }, select: { id: true } });
      for (const { id } of due) await this.anonymize(id);
    } catch (error) {
      console.error('Account maintenance failed', { name: error instanceof Error ? error.name : 'unknown' });
    }
  }
  private async anonymize(id: number) {
    const avatar = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ email: string; avatar_key: string | null }[]>`SELECT email, avatar_key FROM users WHERE id = ${id} AND deletion_at <= CURRENT_TIMESTAMP AND deleted_at IS NULL FOR UPDATE`;
      if (!row) return null;
      await tx.user.update({
        where: { id },
        data: {
          email: `deleted-${id}@deleted.invalid`, display_name: 'Видалений користувач', bio: '', password_hash: '!', role: 'reader', is_blocked: true, block_reason: '',
          avatar_key: null, totp_secret: null, totp_pending: null, totp_last_step: null, email_verified_at: null, deleted_at: new Date(),
        },
      });
      await tx.authSession.deleteMany({ where: { user_id: id } });
      await tx.author.updateMany({ where: { user_id: id }, data: { user_id: null } });
      for (const table of personalTables) await tx.$executeRaw`DELETE FROM ${Prisma.raw(table)} WHERE user_id = ${id}`;
      await tx.$executeRaw`DELETE FROM newsletter_subscribers WHERE email = ${row.email}`;
      await tx.$executeRaw`DELETE FROM invitations WHERE email = ${row.email}`;
      await tx.$executeRaw`DELETE FROM login_attempts WHERE subject = ${row.email}`;
      return row.avatar_key;
    });
    await this.dropAvatar(avatar);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { likePattern } from '../articles/articles.service.js';
import { currentUser, emailAddress } from '../auth/auth.service.js';
import { SecurityService } from '../auth/security.service.js';
import { flag, HttpError, object, optional, queryInteger } from '../common/validation.js';
import { Prisma } from '../generated/prisma/client.js';
import { MailService } from '../platform/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ensureAuthor } from './authors.js';

const roleNames: Record<string, string> = { reader: 'читач', author: 'автор', admin: 'редактор' };
const states: Record<string, Prisma.Sql> = {
  active: Prisma.sql`AND NOT u.is_blocked AND u.deletion_at IS NULL`,
  blocked: Prisma.sql`AND u.is_blocked AND u.deleted_at IS NULL`,
  deletion: Prisma.sql`AND u.deletion_at IS NOT NULL`,
  unverified: Prisma.sql`AND u.email_verified_at IS NULL AND u.deleted_at IS NULL`,
};

@Injectable()
export class UsersService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(SecurityService) private readonly security: SecurityService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}
  list(input: unknown) {
    const query = object(input);
    const q = optional(query.q, 'q', 100);
    const role = optional(query.role, 'role', 10);
    const state = states[optional(query.state, 'state', 20)] ?? Prisma.empty;
    const byRole = role ? Prisma.sql`AND u.role = ${role}` : Prisma.empty;
    return this.db.page(
      Prisma.sql`SELECT u.id, u.email, u.display_name, u.role, u.is_blocked, u.created_at, u.avatar_key, u.deletion_at, u.deleted_at,
        (u.totp_secret IS NOT NULL) AS mfa_enabled, (u.email_verified_at IS NOT NULL) AS email_verified,
        (SELECT MAX(s.last_seen_at) FROM auth_sessions s WHERE s.user_id = u.id) AS last_seen_at,
        (SELECT COUNT(*)::INT FROM comments c WHERE c.user_id = u.id) AS comments
        FROM users u WHERE (u.email ILIKE ${likePattern(q)} OR u.display_name COLLATE pg_c_utf8 ILIKE ${likePattern(q)}) ${byRole} ${state} ORDER BY u.id`,
      queryInteger(query.page, 'page', 1),
      20,
    );
  }
  async details(id: number) {
    const [user, sessions, events] = await Promise.all([
      this.db.user.findUniqueOrThrow({
        where: { id },
        select: { id: true, email: true, display_name: true, role: true, bio: true, is_blocked: true, block_reason: true, avatar_key: true, created_at: true, email_verified_at: true, password_changed_at: true, totp_secret: true, deletion_at: true, deleted_at: true },
      }),
      this.db.authSession.findMany({ where: { user_id: id, expires_at: { gt: new Date() } }, orderBy: { last_seen_at: 'desc' }, select: { id: true, ip: true, user_agent: true, last_seen_at: true } }),
      this.db.$queryRaw`SELECT e.id, e.kind, e.ip, e.user_agent, e.details, e.created_at, a.display_name AS actor FROM security_events e LEFT JOIN users a ON a.id = e.actor_id WHERE e.user_id = ${id} ORDER BY e.id DESC LIMIT 20`,
    ]);
    const { totp_secret, ...profile } = user;
    return { ...profile, mfa_enabled: totp_secret !== null, sessions, events };
  }
  private async target(id: number, request: FastifyRequest) {
    if (id === currentUser(request).id) throw new HttpError(409, 'Власну роль і доступ змінити не можна');
    const user = await this.db.user.findUniqueOrThrow({ where: { id } });
    if (user.deleted_at) throw new HttpError(409, 'Акаунт уже видалено');
    return user;
  }
  async update(id: number, input: unknown, request: FastifyRequest) {
    const before = await this.target(id, request);
    const admin = currentUser(request);
    const body = object(input);
    const role = body.role;
    if (role !== 'reader' && role !== 'author' && role !== 'admin') throw new HttpError(400, 'Оберіть роль', { role: 'Невідома роль' });
    const is_blocked = flag(body.is_blocked, 'is_blocked');
    const block_reason = !is_blocked ? '' : body.block_reason === undefined ? before.block_reason : optional(body.block_reason, 'block_reason', 300);
    const result = await this.db.$transaction(async (tx) => {
      const user = await tx.user.update({ where: { id }, data: { role, is_blocked, block_reason } });
      if (role === 'author') await ensureAuthor(tx, id, user.display_name);
      if (is_blocked) await tx.authSession.deleteMany({ where: { user_id: id } });
      return { id, role, is_blocked };
    });
    const changes: string[] = [];
    if (before.role !== role) {
      const change = `роль: ${roleNames[before.role] ?? before.role} → ${roleNames[role]}`;
      changes.push(change);
      await this.security.record(id, 'role_changed', request, change, admin.id);
    }
    if (before.is_blocked !== is_blocked) {
      changes.push(is_blocked ? `доступ: відкрито → заблоковано${block_reason ? ` (${block_reason})` : ''}` : 'доступ: заблоковано → відкрито');
      await this.security.record(id, is_blocked ? 'blocked' : 'unblocked', request, block_reason, admin.id);
    }
    request.auditNote = changes.join('; ');
    return result;
  }
  async closeSessions(id: number, request: FastifyRequest) {
    await this.target(id, request);
    const result = await this.db.authSession.deleteMany({ where: { user_id: id } });
    await this.security.record(id, 'sessions_closed', request, '', currentUser(request).id);
    request.auditNote = `закрито сеансів: ${result.count}`;
    return { closed: result.count };
  }
  async resetMfa(id: number, request: FastifyRequest) {
    const user = await this.target(id, request);
    if (!user.totp_secret) throw new HttpError(409, 'Двофакторний вхід не ввімкнено');
    await this.security.disableTotp(id);
    await this.db.authSession.deleteMany({ where: { user_id: id } });
    await this.security.record(id, 'mfa_disabled', request, '', currentUser(request).id);
    await this.security.notify(user.email, 'Двофакторний вхід скинуто', 'Редактор скинув двофакторний вхід вашого акаунта. Налаштуйте його знову після входу.');
    request.auditNote = 'двофакторний вхід: увімкнено → скинуто';
    return { ok: true };
  }
  invitations() {
    return this.db.$queryRaw`SELECT i.id, i.email, i.role, i.created_at, i.expires_at, (i.expires_at <= CURRENT_TIMESTAMP) AS expired, u.display_name AS invited_by
      FROM invitations i LEFT JOIN users u ON u.id = i.invited_by WHERE i.accepted_at IS NULL ORDER BY i.id DESC LIMIT 100`;
  }
  async invite(input: unknown, request: FastifyRequest) {
    const body = object(input);
    const email = emailAddress(body.email);
    const role = body.role;
    if (role !== 'author' && role !== 'admin') throw new HttpError(400, 'Оберіть роль', { role: 'Автор або редактор' });
    if (await this.db.user.findUnique({ where: { email } })) throw new HttpError(409, 'Акаунт із цією поштою вже є. Змініть його роль у списку', { email: 'Акаунт уже існує' });
    const value = randomBytes(32).toString('base64url');
    const hash = createHash('sha256').update(value).digest('hex');
    const admin = currentUser(request);
    await this.db.$transaction([
      this.db.$executeRaw`DELETE FROM invitations WHERE email = ${email} AND accepted_at IS NULL`,
      this.db.$executeRaw`INSERT INTO invitations(email, role, token_hash, invited_by, expires_at) VALUES (${email}, ${role}, ${hash}, ${admin.id}, CURRENT_TIMESTAMP + INTERVAL '7 days')`,
    ]);
    await this.mail.send(email, 'Запрошення до редакції «Контуру»', `Вас запрошують, роль: ${roleNames[role]}. Посилання діє 7 днів: ${this.mail.link(`/invite?token=${value}`)}`);
    request.auditNote = `запрошено, роль: ${roleNames[role]}`;
    return { ok: true };
  }
  async revoke(id: number, request: FastifyRequest) {
    const removed = await this.db.$executeRaw`DELETE FROM invitations WHERE id = ${id} AND accepted_at IS NULL`;
    if (!removed) throw new HttpError(404, 'Запрошення не знайдено');
    request.auditNote = 'запрошення відкликано';
    return { ok: true };
  }
  audit(input: unknown) {
    const query = object(input);
    const q = optional(query.q, 'q', 100);
    const area = optional(query.area, 'area', 20);
    const method = optional(query.method, 'method', 10);
    const search = q ? Prisma.sql`AND (u.display_name COLLATE pg_c_utf8 ILIKE ${likePattern(q)} OR l.details COLLATE pg_c_utf8 ILIKE ${likePattern(q)})` : Prisma.empty;
    const byArea = area ? Prisma.sql`AND split_part(l.action, '/', 2) = ${area}` : Prisma.empty;
    const byMethod = method ? Prisma.sql`AND split_part(l.action, ' ', 1) = ${method}` : Prisma.empty;
    return this.db.page(
      Prisma.sql`SELECT l.id, l.action, l.details, l.ip, l.created_at, u.display_name FROM audit_log l LEFT JOIN users u ON u.id = l.user_id WHERE TRUE ${search} ${byArea} ${byMethod} ORDER BY l.id DESC`,
      queryInteger(query.page, 'page', 1),
      30,
    );
  }
}

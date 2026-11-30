import { Inject, Injectable } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { cookie } from '../common/cookies.js';
import { HttpError, object, text } from '../common/validation.js';
import { MailService } from '../platform/mail.service.js';
import { PLATFORM, type PlatformOptions } from '../platform/options.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ensureAuthor } from '../users/authors.js';
import { hashPassword, verifyPassword } from './password.js';
import { SecurityService } from './security.service.js';

export type Role = 'reader' | 'author' | 'admin';
export interface AuthUser {
  id: number;
  email: string;
  display_name: string;
  role: Role;
  author_id: number | null;
  bio: string;
  avatar_key: string | null;
  email_verified: boolean;
  mfa_enabled: boolean;
  deletion_at: Date | null;
}
interface AuthSessionState {
  id: number;
  confirmed_at: Date;
}
interface Account {
  id: number;
  email: string;
  display_name: string;
  bio: string;
  avatar_key: string | null;
  email_verified_at: Date | null;
  totp_secret: string | null;
  deletion_at: Date | null;
  author: { id: number } | null;
}
declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser | null;
    authSession?: AuthSessionState;
    auditNote?: string;
  }
}
const confirmMinutes = 10;
const sessionSeconds = 14 * 24 * 60 * 60;
const fallbackHash = `pbkdf2-sha256$600000$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const isRole = (value: string): value is Role => value === 'reader' || value === 'author' || value === 'admin';

const view = (account: Account, role: Role): AuthUser => ({
  id: account.id,
  email: account.email,
  display_name: account.display_name,
  role,
  bio: account.bio,
  author_id: account.author?.id ?? null,
  avatar_key: account.avatar_key,
  email_verified: account.email_verified_at !== null,
  mfa_enabled: account.totp_secret !== null,
  deletion_at: account.deletion_at,
});

function token(request: FastifyRequest) {
  const value = cookie(request, 'kontur_auth');
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
}
export function emailAddress(value: unknown) {
  const email = text(value, 'email', 100).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Перевірте пошту', { email: 'Наприклад, name@example.com' });
  return email;
}
function passwordValue(value: unknown, min: number) {
  if (typeof value !== 'string' || value.length < min || value.length > 128)
    throw new HttpError(400, 'Перевірте пароль', { password: `Від ${min} до 128 символів` });
  return value;
}
const commonPasswords = new Set(['1234567890', '12345678901', '123456789012', 'password123', 'password1234', 'qwertyuiop', 'qwerty12345', 'administrator', 'йцукенгшщз', 'пароль12345']);
function newPassword(value: unknown, email: string) {
  const password = passwordValue(value, 10);
  const plain = password.toLowerCase();
  if (commonPasswords.has(plain) || plain === email || new Set(plain).size < 4)
    throw new HttpError(400, 'Пароль надто простий', { password: 'Оберіть пароль, який важко вгадати' });
  return password;
}
export function currentUser(request: FastifyRequest): AuthUser {
  if (!request.authUser) throw new HttpError(401, 'Увійдіть до облікового запису');
  return request.authUser;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(SecurityService) private readonly security: SecurityService,
    @Inject(PLATFORM) private readonly options: PlatformOptions,
  ) {}
  private get secure() {
    return this.options.publicOrigin?.startsWith('https:') ? '; Secure' : '';
  }
  async resolve(request: FastifyRequest): Promise<AuthUser | null> {
    const value = token(request);
    if (!value) return null;
    const session = await this.db.authSession.findFirst({
      where: { token_hash: digest(value), expires_at: { gt: new Date() } },
      include: { user: { include: { author: { select: { id: true } } } } },
    });
    if (!session || session.user.is_blocked || !isRole(session.user.role)) return null;
    request.authSession = { id: session.id, confirmed_at: session.confirmed_at };
    if (Date.now() - session.last_seen_at.getTime() > 60000)
      await this.db.authSession.updateMany({ where: { id: session.id }, data: { last_seen_at: new Date(), ip: request.ip } });
    return view(session.user, session.user.role);
  }
  confirmed(request: FastifyRequest) {
    return Boolean(request.authSession && Date.now() - request.authSession.confirmed_at.getTime() < confirmMinutes * 60000);
  }
  async confirm(input: unknown, user: AuthUser, request: FastifyRequest) {
    await this.checkPassword(user, passwordValue(object(input).password, 1), request, 'password');
    await this.db.authSession.updateMany({ where: { id: request.authSession?.id ?? 0 }, data: { confirmed_at: new Date() } });
    return { ok: true };
  }
  private async checkPassword(user: AuthUser, password: string, request: FastifyRequest, field: string) {
    const account = await this.db.user.findUniqueOrThrow({ where: { id: user.id } });
    await this.security.reserve(user.email, request.ip);
    if (!(await verifyPassword(password, account.password_hash))) {
      await this.security.record(user.id, 'confirm_failed', request);
      throw new HttpError(400, 'Пароль неправильний', { [field]: 'Перевірте пароль' });
    }
    await this.security.release(user.email, request.ip);
  }
  private async start(userId: number, request: FastifyRequest, reply: FastifyReply) {
    const value = randomBytes(32).toString('base64url');
    const previous = token(request);
    await this.db.$transaction(async (tx) => {
      if (previous) await tx.authSession.deleteMany({ where: { token_hash: digest(previous) } });
      await tx.authSession.deleteMany({ where: { expires_at: { lte: new Date() } } });
      await tx.authSession.create({ data: { token_hash: digest(value), user_id: userId, expires_at: new Date(Date.now() + sessionSeconds * 1000), user_agent: (request.headers['user-agent'] ?? '').slice(0, 200), ip: request.ip } });
    });
    reply.header('Set-Cookie', `kontur_auth=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionSeconds}${this.secure}`);
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId }, include: { author: { select: { id: true } } } });
    return { user: view(user, isRole(user.role) ? user.role : 'reader') };
  }
  async login(input: unknown, request: FastifyRequest, reply: FastifyReply) {
    const body = object(input);
    const email = emailAddress(body.email);
    const password = passwordValue(body.password, 1);
    await this.security.reserve(email, request.ip);
    const account = await this.db.user.findUnique({ where: { email } });
    const valid = await verifyPassword(password, account?.password_hash ?? fallbackHash);
    if (account && !valid) await this.security.record(account.id, 'login_failed', request);
    if (!account || !valid) throw new HttpError(401, 'Неправильна пошта або пароль');
    if (account.is_blocked) throw new HttpError(403, account.block_reason ? `Обліковий запис заблоковано: ${account.block_reason}` : 'Обліковий запис заблоковано');
    await this.security.release(email, request.ip);
    if (account.totp_secret) return { challenge: await this.security.issue(account.id, 'mfa', '', 5) };
    return this.enter(account.id, email, request, reply);
  }
  private async enter(id: number, email: string, request: FastifyRequest, reply: FastifyReply) {
    await this.security.login(id, email, request);
    return this.start(id, request, reply);
  }
  async loginMfa(input: unknown, request: FastifyRequest, reply: FastifyReply) {
    const body = object(input);
    const hash = digest(text(body.challenge, 'challenge', 100));
    const code = text(body.code, 'code', 40);
    const [row] = await this.db.$queryRaw<{ user_id: number }[]>`SELECT user_id FROM account_tokens WHERE token_hash = ${hash} AND kind = 'mfa' AND expires_at > CURRENT_TIMESTAMP`;
    if (!row) throw new HttpError(410, 'Час вичерпано. Увійдіть ще раз');
    const subject = `mfa:${row.user_id}`;
    await this.security.reserve(subject, '');
    if (!(await this.security.verifySecondFactor(row.user_id, code, request))) {
      await this.security.record(row.user_id, 'mfa_failed', request);
      throw new HttpError(401, 'Код не підійшов', { code: 'Перевірте код або використайте резервний' });
    }
    const consumed = await this.db.$executeRaw`DELETE FROM account_tokens WHERE token_hash = ${hash}`;
    const account = await this.db.user.findUniqueOrThrow({ where: { id: row.user_id } });
    if (!consumed || account.is_blocked) throw new HttpError(410, 'Увійдіть ще раз');
    await this.security.release(subject, '');
    return this.enter(account.id, account.email, request, reply);
  }
  async sendVerification(id: number, email: string) {
    const value = await this.security.issue(id, 'email', email, 24 * 60);
    await this.mail.send(email, 'Підтвердьте пошту в «Контурі»', `Посилання діє 24 години: ${this.mail.link(`/verify?token=${value}`)}`);
  }
  async verifyEmail(input: unknown, request: FastifyRequest) {
    const hash = digest(text(object(input).token, 'token', 100));
    const result = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ user_id: number; payload: string }[]>`DELETE FROM account_tokens WHERE token_hash = ${hash} AND kind = 'email' AND expires_at > CURRENT_TIMESTAMP RETURNING user_id, payload`;
      if (!row) throw new HttpError(404, 'Посилання більше не діє. Запросіть нове');
      const before = await tx.user.findUniqueOrThrow({ where: { id: row.user_id } });
      if (before.is_blocked) throw new HttpError(403, 'Обліковий запис заблоковано');
      await tx.user.update({ where: { id: before.id }, data: { email: row.payload, email_verified_at: new Date() } });
      if (before.email !== row.payload) await tx.$executeRaw`DELETE FROM password_resets WHERE user_id = ${before.id}`;
      return { id: before.id, previous: before.email, email: row.payload };
    });
    const changed = result.previous !== result.email;
    await this.security.record(result.id, changed ? 'email_changed' : 'email_verified', request);
    if (changed) await this.security.notify(result.previous, 'Пошту акаунта змінено', 'Адресу входу до вашого акаунта змінено. Якщо це були не ви, напишіть редакції.');
    return { email: result.email, changed };
  }
  async invitation(input: unknown) {
    const hash = digest(text(object(input).token, 'token', 100));
    const [row] = await this.db.$queryRaw<{ email: string; role: string }[]>`SELECT email, role FROM invitations WHERE token_hash = ${hash} AND accepted_at IS NULL AND expires_at > CURRENT_TIMESTAMP`;
    if (!row) throw new HttpError(404, 'Запрошення більше не діє. Попросіть редактора надіслати нове');
    return row;
  }
  async acceptInvitation(input: unknown, request: FastifyRequest, reply: FastifyReply) {
    const body = object(input);
    const { email } = await this.invitation(input);
    const hash = digest(text(body.token, 'token', 100));
    const display_name = text(body.display_name, 'display_name', 80, 2);
    const password_hash = await hashPassword(newPassword(body.password, email));
    const id = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ email: string; role: string }[]>`UPDATE invitations SET accepted_at = CURRENT_TIMESTAMP WHERE token_hash = ${hash} AND accepted_at IS NULL AND expires_at > CURRENT_TIMESTAMP RETURNING email, role`;
      if (!row) throw new HttpError(404, 'Запрошення більше не діє');
      const account = await tx.user.create({ data: { email: row.email, display_name, password_hash, role: row.role, email_verified_at: new Date() } });
      if (row.role === 'author') await ensureAuthor(tx, account.id, display_name);
      return account.id;
    });
    await this.security.record(id, 'invitation_accepted', request);
    return this.enter(id, email, request, reply);
  }
  async forgot(input: unknown) {
    const email = emailAddress(object(input).email);
    const account = await this.db.user.findUnique({ where: { email } });
    if (account && !account.is_blocked) {
      const value = randomBytes(32).toString('base64url');
      await this.db.$executeRaw`DELETE FROM password_resets WHERE user_id = ${account.id} OR expires_at <= CURRENT_TIMESTAMP`;
      await this.db.$executeRaw`INSERT INTO password_resets(token_hash, user_id, expires_at) VALUES (${digest(value)}, ${account.id}, CURRENT_TIMESTAMP + INTERVAL '30 minutes')`;
      await this.mail.send(email, 'Відновлення доступу до «Контуру»', `Посилання діє 30 хвилин: ${this.mail.link(`/reset?token=${value}`)}`);
    }
    return { ok: true };
  }
  async reset(input: unknown, request: FastifyRequest) {
    const body = object(input);
    const hash = digest(text(body.token, 'token', 100));
    const password_hash = await hashPassword(passwordValue(body.password, 10));
    const user = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ user_id: number }[]>`DELETE FROM password_resets WHERE token_hash = ${hash} AND expires_at > CURRENT_TIMESTAMP RETURNING user_id`;
      if (!row) throw new HttpError(404, 'Посилання більше не діє. Запросіть нове');
      const account = await tx.user.findUniqueOrThrow({ where: { id: row.user_id } });
      newPassword(body.password, account.email);
      await tx.user.update({ where: { id: account.id }, data: { password_hash, password_changed_at: new Date(), email_verified_at: account.email_verified_at ?? new Date() } });
      await tx.$executeRaw`DELETE FROM account_tokens WHERE user_id = ${account.id}`;
      await tx.authSession.deleteMany({ where: { user_id: account.id } });
      return account;
    });
    await this.security.record(user.id, 'password_reset', request);
    await this.security.notify(user.email, 'Пароль змінено', 'Пароль вашого акаунта відновлено за посиланням із листа. Якщо це були не ви, відновіть доступ ще раз.');
    return { ok: true };
  }
  async changePassword(input: unknown, user: AuthUser, request: FastifyRequest, reply: FastifyReply) {
    const body = object(input);
    await this.checkPassword(user, passwordValue(body.current, 1), request, 'current');
    const password_hash = await hashPassword(newPassword(body.password, user.email));
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { password_hash, password_changed_at: new Date() } });
      await tx.$executeRaw`DELETE FROM account_tokens WHERE user_id = ${user.id}`;
      await tx.$executeRaw`DELETE FROM password_resets WHERE user_id = ${user.id}`;
      await tx.authSession.deleteMany({ where: { user_id: user.id } });
    });
    await this.security.record(user.id, 'password_changed', request);
    await this.security.notify(user.email, 'Пароль змінено', 'Пароль вашого акаунта змінено, інші сеанси закрито. Якщо це були не ви, відновіть доступ.');
    return this.start(user.id, request, reply);
  }
  profile(input: unknown, user: AuthUser) {
    const body = object(input);
    return this.db.user.update({ where: { id: user.id }, data: { display_name: text(body.display_name, 'display_name', 80, 2), bio: text(body.bio, 'bio', 300, 0) }, select: { display_name: true, bio: true } });
  }
  async sessions(user: AuthUser, request: FastifyRequest) {
    const current = token(request);
    const items = await this.db.authSession.findMany({ where: { user_id: user.id, expires_at: { gt: new Date() } }, orderBy: { last_seen_at: 'desc' } });
    return items.map((item) => ({ id: item.id, ip: item.ip, last_seen_at: item.last_seen_at, created_at: item.created_at, user_agent: item.user_agent, current: Boolean(current) && item.token_hash === digest(current ?? '') }));
  }
  async closeOthers(user: AuthUser, request: FastifyRequest) {
    const result = await this.db.authSession.deleteMany({ where: { user_id: user.id, token_hash: { not: digest(token(request) ?? '') } } });
    if (result.count) await this.security.record(user.id, 'sessions_closed', request);
    return { closed: result.count };
  }
  async closeSession(id: number, user: AuthUser, request: FastifyRequest) {
    if (id === request.authSession?.id) throw new HttpError(409, 'Поточний сеанс закриває кнопка «Вийти»');
    const result = await this.db.authSession.deleteMany({ where: { id, user_id: user.id } });
    if (!result.count) throw new HttpError(404, 'Сеанс уже закрито');
    await this.security.record(user.id, 'session_closed', request);
    return { ok: true };
  }
  async register(input: unknown, request: FastifyRequest, reply: FastifyReply) {
    const body = object(input);
    const email = emailAddress(body.email);
    const password = newPassword(body.password, email);
    const display_name = text(body.display_name, 'display_name', 80, 2);
    const account = await this.db.user.create({ data: { email, display_name, password_hash: await hashPassword(password), role: 'reader' } });
    await this.security.record(account.id, 'registered', request);
    await this.sendVerification(account.id, email);
    return this.enter(account.id, email, request, reply);
  }
  async logout(request: FastifyRequest, reply: FastifyReply) {
    const value = token(request);
    if (value) await this.db.authSession.deleteMany({ where: { token_hash: digest(value) } });
    reply.header('Set-Cookie', `kontur_auth=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${this.secure}`);
    return { ok: true };
  }
}

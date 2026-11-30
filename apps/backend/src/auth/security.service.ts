import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from '../common/validation.js';
import { MailService } from '../platform/mail.service.js';
import { PLATFORM, type PlatformOptions } from '../platform/options.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { matchStep, newSecret, seal, unseal } from './totp.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const agent = (request: FastifyRequest) => (request.headers['user-agent'] ?? '').slice(0, 200);
const attemptLimit = 5;

@Injectable()
export class SecurityService implements OnModuleInit {
  private key = Buffer.alloc(32);
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(PLATFORM) private readonly options: PlatformOptions,
  ) {}
  async onModuleInit() {
    const file = path.join(path.dirname(this.options.mailRoot), 'auth.key');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }).catch((error: unknown) => {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') throw error;
    });
    this.key = Buffer.from((await readFile(file, 'utf8')).trim(), 'hex');
    if (this.key.length !== 32) throw new Error('Файл auth.key пошкоджено');
  }
  async record(userId: number, kind: string, request: FastifyRequest, details = '', actorId: number | null = null) {
    await this.db.$executeRaw`INSERT INTO security_events(user_id, actor_id, kind, ip, user_agent, details)
      VALUES (${userId}, ${actorId}, ${kind}, ${actorId ? '' : request.ip}, ${actorId ? '' : agent(request)}, ${details.slice(0, 300)})`;
  }
  async notify(to: string, subject: string, text: string) {
    await this.mail.send(to, subject, text).catch((error: unknown) => console.error('Mail failed', { name: error instanceof Error ? error.name : 'unknown' }));
  }
  async login(userId: number, email: string, request: FastifyRequest) {
    const [seen] = await this.db.$queryRaw<{ total: number; known: boolean; wanted: boolean }[]>`
      SELECT COUNT(*)::INT AS total, COALESCE(bool_or(user_agent = ${agent(request)}), FALSE) AS known,
        COALESCE((SELECT new_device FROM notification_settings WHERE user_id = ${userId}), TRUE) AS wanted
      FROM security_events WHERE user_id = ${userId} AND kind = 'login'`;
    await this.record(userId, 'login', request);
    if (seen?.total && !seen.known && seen.wanted)
      await this.notify(email, 'Вхід із нового пристрою', `Браузер: ${agent(request) || 'невідомий'}\nАдреса: ${request.ip}\nЯкщо це були не ви, змініть пароль: ${this.mail.link('/settings/security')}`);
  }
  async reserve(subject: string, ip: string) {
    const [row] = await this.db.$queryRaw<{ id: bigint }[]>`INSERT INTO login_attempts(subject, ip) VALUES (${subject}, ${ip}) RETURNING id`;
    const id = row?.id ?? 0n;
    const [count] = await this.db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::INT AS total FROM login_attempts
      WHERE subject = ${subject} AND ip = ${ip} AND id <= ${id} AND created_at > CURRENT_TIMESTAMP - INTERVAL '15 minutes'`;
    if ((count?.total ?? 0) <= attemptLimit) return;
    await this.db.$executeRaw`DELETE FROM login_attempts WHERE id = ${id}`;
    throw new HttpError(429, 'Забагато невдалих спроб. Повторіть за 15 хвилин');
  }
  async release(subject: string, ip: string) {
    await this.db.$executeRaw`DELETE FROM login_attempts WHERE subject = ${subject} AND ip = ${ip}`;
  }
  async issue(userId: number, kind: 'email' | 'mfa', payload: string, minutes: number) {
    const value = randomBytes(32).toString('base64url');
    await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM account_tokens WHERE (user_id = ${userId} AND kind = 'email' AND ${kind} = 'email') OR expires_at <= CURRENT_TIMESTAMP`;
      await tx.$executeRaw`INSERT INTO account_tokens(token_hash, user_id, kind, payload, expires_at) VALUES (${digest(value)}, ${userId}, ${kind}, ${payload}, CURRENT_TIMESTAMP + make_interval(mins => ${minutes}::INT))`;
    });
    return value;
  }
  async prepareTotp(userId: number, email: string) {
    const secret = newSecret();
    const changed = await this.db.user.updateMany({ where: { id: userId, totp_secret: null }, data: { totp_pending: seal(secret, this.key) } });
    if (!changed.count) throw new HttpError(409, 'Двофакторний вхід уже ввімкнено');
    return { secret, uri: `otpauth://totp/${encodeURIComponent(`Контур:${email}`)}?secret=${secret}&issuer=${encodeURIComponent('Контур')}` };
  }
  async enableTotp(userId: number, code: string) {
    const account = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!account.totp_pending || account.totp_secret) throw new HttpError(409, 'Почніть налаштування спочатку');
    const step = matchStep(unseal(account.totp_pending, this.key), code);
    if (step === null) throw new HttpError(400, 'Код не підійшов', { code: 'Перевірте код і час на телефоні' });
    const changed = await this.db.user.updateMany({
      where: { id: userId, totp_pending: account.totp_pending, totp_secret: null },
      data: { totp_secret: account.totp_pending, totp_pending: null, totp_last_step: step },
    });
    if (!changed.count) throw new HttpError(409, 'Почніть налаштування спочатку');
    return this.recoveryCodes(userId);
  }
  async disableTotp(userId: number) {
    await this.db.$transaction([
      this.db.user.update({ where: { id: userId }, data: { totp_secret: null, totp_pending: null, totp_last_step: null } }),
      this.db.$executeRaw`DELETE FROM recovery_codes WHERE user_id = ${userId}`,
      this.db.$executeRaw`DELETE FROM account_tokens WHERE user_id = ${userId} AND kind = 'mfa'`,
    ]);
  }
  async recoveryCodes(userId: number) {
    const codes = Array.from({ length: 10 }, () => (randomBytes(8).toString('hex').match(/.{4}/g) ?? []).join('-'));
    const hashes = codes.map((code) => digest(normalize(code)));
    await this.db.$transaction([
      this.db.$executeRaw`DELETE FROM recovery_codes WHERE user_id = ${userId}`,
      this.db.$executeRaw`INSERT INTO recovery_codes(user_id, code_hash) SELECT ${userId}::INT, unnest(${hashes}::TEXT[])`,
    ]);
    return codes;
  }
  async verifySecondFactor(userId: number, code: string, request: FastifyRequest) {
    const account = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!account.totp_secret) return false;
    const step = matchStep(unseal(account.totp_secret, this.key), code.replace(/\s/g, ''));
    if (step !== null)
      return (await this.db.$executeRaw`UPDATE users SET totp_last_step = ${step} WHERE id = ${userId} AND (totp_last_step IS NULL OR totp_last_step < ${step})`) === 1;
    const used = await this.db.$executeRaw`UPDATE recovery_codes SET used_at = CURRENT_TIMESTAMP WHERE user_id = ${userId} AND code_hash = ${digest(normalize(code))} AND used_at IS NULL`;
    if (used) await this.record(userId, 'recovery_code_used', request);
    return used === 1;
  }
}

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import sharp from 'sharp';
import { root, startDatabase, type RunningDatabase } from '../scripts/database.ts';
import { migrate } from '../scripts/runtime.ts';
import { seed } from '../scripts/seed.ts';

interface Application {
  listen: (port: number, host: string) => Promise<unknown>;
  getUrl: () => Promise<string>;
  close: () => Promise<void>;
  get: <T>(token: unknown) => T;
}
interface BackendModule {
  createApplication: (options: Record<string, unknown>) => Promise<Application>;
}
interface Account { email: string; password: string; role: string }
interface Row { id: number; title: string; slug: string; status: string; version: number }
interface Reply<T> { status: number; body: T }

let database: RunningDatabase;
let app: Application;
let db: pg.Client;
let base = '';
let accounts: Account[] = [];
const mailRoot = path.join(root, '.local/tests/mail');

class Client {
  private cookies = new Map<string, string>();
  async call<T = Record<string, unknown>>(url: string, method = 'GET', body?: unknown): Promise<Reply<T>> {
    const response = await fetch(`${base}/api${url}`, {
      method,
      headers: { cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; '), origin: base, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const item of response.headers.getSetCookie()) {
      const [key = '', value = ''] = (item.split(';')[0] ?? '').split('=');
      this.cookies.set(key, value);
    }
    return { status: response.status, body: (await response.json()) as T };
  }
  async upload(data: Buffer<ArrayBufferLike>, url = '/manage/media'): Promise<Reply<{ id: number; key: string }>> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(data)], { type: 'image/png' }), 'test.png');
    const response = await fetch(`${base}/api${url}`, { method: 'POST', headers: { cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; '), origin: base }, body: form });
    return { status: response.status, body: (await response.json()) as { id: number; key: string } };
  }
}
async function client(role?: string) {
  const result = new Client();
  await result.call('/session');
  if (role) {
    const account = accounts.find((item) => item.role === role);
    assert.ok(account);
    const login = await result.call('/auth/login', 'POST', { email: account.email, password: account.password });
    assert.equal(login.status, 200);
  }
  return result;
}
async function draft(owner: Client, slug: string) {
  const payload = { title: `Тест ${slug}`, slug, lead: 'Достатньо довгий лід матеріалу', body: 'Змістовний абзац тестового матеріалу. '.repeat(4), author_id: 1, category_id: 1, cover_seed: 7, is_featured: false, tag_ids: [1, 2] };
  const created = await owner.call<{ id: number }>('/manage/articles', 'POST', payload);
  assert.equal(created.status, 201);
  return { id: created.body.id, payload };
}

before(async () => {
  await rm(mailRoot, { recursive: true, force: true });
  accounts = JSON.parse(await readFile(path.join(root, 'data/demo-accounts.json'), 'utf8')) as Account[];
  database = await startDatabase({ test: true });
  await migrate(database.url);
  await seed(database.url);
  const entry = new URL('../apps/backend/dist/application.js', import.meta.url).href;
  const backend = (await import(entry)) as BackendModule;
  app = await backend.createApplication({ connectionString: database.url, cacheSeconds: 0, authLimit: 1000, requestLimit: 100000, mediaRoot: path.join(root, '.local/tests/media'), mailRoot });
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
  db = new pg.Client({ connectionString: database.url });
  await db.connect();
});
after(async () => {
  await db?.end();
  await app?.close();
  database?.stop();
});

test('публічні сторінки віддають лише опубліковані матеріали', async () => {
  const guest = await client();
  const list = await guest.call<{ items: Row[]; total: number }>('/articles');
  assert.equal(list.status, 200);
  assert.equal(list.body.total, 23);
  assert.equal((await guest.call('/home')).status, 200);
  assert.equal((await guest.call('/articles/atlas-zvukiv')).status, 404);
  assert.equal((await guest.call<{ total: number }>('/articles?q=%25')).body.total, 0);
  assert.equal((await guest.call('/articles?sort=bad')).status, 400);
});

test('ролі обмежують керування', async () => {
  const guest = await client();
  const reader = await client('reader');
  const author = await client('author');
  assert.equal((await guest.call('/manage/overview')).status, 401);
  assert.equal((await reader.call('/manage/overview')).status, 403);
  assert.equal((await author.call('/manage/overview')).status, 200);
  assert.equal((await author.call('/manage/comments')).status, 403);
  const foreign = await db.query<{ id: number }>("SELECT id FROM articles WHERE slug = 'ekonomika-rukhu'");
  assert.equal((await author.call(`/manage/articles/${foreign.rows[0]?.id}`)).status, 404);
});

test('повний шлях статті від чернетки до архіву', async () => {
  const author = await client('author');
  const admin = await client('admin');
  const { id, payload } = await draft(author, 'shliakh-statti');
  const details = await author.call<Row>(`/manage/articles/${id}`);
  assert.equal(details.body.version, 1);
  const saved = await author.call<{ version: number }>(`/manage/articles/${id}`, 'PATCH', { ...payload, title: 'Змінений заголовок', version: 1 });
  assert.equal(saved.body.version, 2);
  assert.equal((await author.call(`/manage/articles/${id}`, 'PATCH', { ...payload, version: 1 })).status, 409);
  assert.equal((await author.call(`/manage/articles/${id}/status`, 'POST', { status: 'published', version: 2 })).status, 403);
  assert.equal((await author.call(`/manage/articles/${id}/status`, 'POST', { status: 'review', version: 2 })).status, 200);
  assert.equal((await author.call(`/manage/articles/${id}`, 'PATCH', { ...payload, version: 3 })).status, 403);
  assert.equal((await admin.call(`/manage/articles/${id}/status`, 'POST', { status: 'archived', version: 3 })).status, 409);
  assert.equal((await admin.call(`/manage/articles/${id}/status`, 'POST', { status: 'published', version: 3 })).status, 200);
  assert.equal((await admin.call('/articles/shliakh-statti')).status, 200);
  assert.equal((await admin.call(`/manage/articles/${id}/status`, 'POST', { status: 'archived', version: 4 })).status, 200);
  assert.equal((await admin.call('/articles/shliakh-statti')).status, 404);
  const history = await db.query<{ new_status: string; changed_by: number | null }>('SELECT new_status, changed_by FROM article_status_history WHERE article_id = $1 ORDER BY id', [id]);
  assert.deepEqual(history.rows.map((row) => row.new_status), ['draft', 'review', 'published', 'archived']);
  assert.ok(history.rows.every((row) => row.changed_by));
});

test('запланована стаття публікується у свій час', async () => {
  const admin = await client('admin');
  const { id } = await draft(admin, 'zaplanovana-stattia');
  const past = await admin.call(`/manage/articles/${id}/status`, 'POST', { status: 'scheduled', version: 1, scheduled_at: new Date(Date.now() - 1000).toISOString() });
  assert.equal(past.status, 400);
  const planned = new Date(Date.now() + 1500);
  assert.equal((await admin.call(`/manage/articles/${id}/status`, 'POST', { status: 'scheduled', version: 1, scheduled_at: planned.toISOString() })).status, 200);
  assert.equal((await admin.call('/articles/zaplanovana-stattia')).status, 404);
  await new Promise((resolve) => setTimeout(resolve, 1700));
  await db.query('SELECT publish_due_articles()');
  const article = await admin.call<{ published_at: string }>('/articles/zaplanovana-stattia');
  assert.equal(article.status, 200);
  assert.equal(new Date(article.body.published_at).getTime(), planned.getTime());
});

test('коментар з’являється після модерації', async () => {
  const reader = await client('reader');
  const guest = await client();
  const admin = await client('admin');
  const url = '/articles/dvir-bez-znakiv/comments';
  assert.equal((await guest.call(url, 'POST', { body: 'Без входу' })).status, 401);
  const created = await reader.call<{ id: number; status: string }>(url, 'POST', { body: 'Потрібна думка модератора' });
  assert.equal(created.body.status, 'pending');
  const has = async (viewer: Client) => (await viewer.call<Row[]>(url)).body.some((item) => item.id === created.body.id);
  assert.equal(await has(guest), false);
  assert.equal(await has(reader), true);
  assert.equal((await reader.call(url, 'POST', { body: 'Відповідь зарано', parent_id: created.body.id })).status, 409);
  assert.equal((await reader.call('/manage/comments', 'PATCH', { ids: [created.body.id], status: 'approved' })).status, 403);
  assert.equal((await admin.call('/manage/comments', 'PATCH', { ids: [created.body.id], status: 'approved' })).status, 200);
  assert.equal(await has(guest), true);
  await assert.rejects(db.query("INSERT INTO comments(article_id, user_id, body) SELECT id, 1, 'текст' FROM articles WHERE slug = 'atlas-zvukiv'"), { code: '23514' });
});

test('перегляд рахується один раз на відвідувача за день', async () => {
  const guest = await client();
  const url = '/articles/knyzhka-na-poliakh';
  const initial = (await guest.call<{ views_count: number }>(url)).body.views_count;
  assert.equal((await guest.call<{ counted: boolean }>(`${url}/view`, 'POST', {})).body.counted, true);
  assert.equal((await guest.call<{ counted: boolean }>(`${url}/view`, 'POST', {})).body.counted, false);
  assert.equal((await guest.call<{ views_count: number }>(url)).body.views_count, initial + 1);
  const mismatch = await db.query('SELECT a.id FROM articles a LEFT JOIN article_views v ON v.article_id = a.id GROUP BY a.id HAVING a.views_count <> COUNT(v.id)');
  assert.equal(mismatch.rowCount, 0);
});

test('аналітика, довідники та SQL-запити', async () => {
  const admin = await client('admin');
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' }).format(new Date());
  const from = new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0, 10);
  const report = await admin.call<{ totals: { views: number }; daily: { views: number }[] }>(`/manage/analytics?from=${from}&to=${today}`);
  assert.equal(report.status, 200);
  assert.equal(report.body.daily.length, 30);
  assert.equal(report.body.daily.reduce((sum, item) => sum + item.views, 0), report.body.totals.views);
  assert.equal((await admin.call(`/manage/analytics?from=${today}&to=${from}`)).status, 400);
  assert.equal((await admin.call('/manage/taxonomy/categories/1', 'DELETE', {})).status, 409);
  const tag = await admin.call<{ id: number }>('/manage/taxonomy/tags', 'POST', { name: 'тестовий', slug: 'testovyi' });
  assert.equal(tag.status, 201);
  assert.equal((await admin.call('/manage/taxonomy/tags', 'POST', { name: 'тестовий', slug: 'testovyi' })).status, 409);
  assert.equal((await admin.call(`/manage/taxonomy/tags/${tag.body.id}`, 'DELETE', {})).status, 200);
  const queries = await admin.call<{ stage: number; id: number; title: string }[]>('/manage/labs');
  for (const query of queries.body) assert.equal((await admin.call(`/manage/labs/run?stage=${query.stage}&query=${query.id}`)).status, 200, query.title);
});

test('запити з іншого джерела відхиляються', async () => {
  const guest = await client();
  assert.equal((await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' })).status, 403);
  assert.equal((await fetch(`${base}/api/auth/login`, { method: 'POST', body: 'x' })).status, 403);
  assert.equal((await guest.call('/auth/login', 'POST', { email: 'admin@kontur.test', password: 'неправильний' })).status, 401);
});

async function lastMail(to: string) {
  for (const name of (await readdir(mailRoot)).sort().reverse()) {
    const content = await readFile(path.join(mailRoot, name), 'utf8');
    if (content.startsWith(`To: ${to}`)) return /token=([\w-]+)/.exec(content)?.[1] ?? '';
  }
  return '';
}

test('бібліотека читача: збережене, стеження, історія', async () => {
  const reader = await client('reader');
  const article = (await reader.call<{ id: number; author_id: number }>('/articles/rynok-o-piatii')).body;
  await reader.call('/me/bookmarks', 'POST', { article_id: article.id, on: true });
  await reader.call('/me/follows', 'POST', { kind: 'author', id: article.author_id, on: true });
  await reader.call('/articles/rynok-o-piatii/view', 'POST', {});
  const library = (await reader.call<{ saved: Row[]; history: Row[]; feed: Row[] }>('/me/library')).body;
  assert.deepEqual(library.saved.map((item) => item.id), [article.id]);
  assert.ok(library.history.some((item) => item.id === article.id));
  assert.ok(library.feed.length > 0 && library.feed.every((item) => item.id !== article.id));
  await reader.call('/me/history', 'DELETE', {});
  assert.equal((await reader.call<{ history: Row[] }>('/me/library')).body.history.length, 0);
  assert.equal((await (await client()).call('/me/library')).status, 401);
});

test('вподобання та скарги на коментарі', async () => {
  const admin = await client('admin');
  const reader = await client('reader');
  const url = '/articles/tysha-v-servernii/comments';
  const target = (await reader.call<{ id: number; display_name: string }[]>(url)).body.find((item) => item.display_name === 'Тарас Вовк');
  assert.ok(target);
  for (let index = 0; index < 2; index += 1) await reader.call(`/comments/${target.id}/like`, 'POST', { on: true });
  assert.equal((await reader.call<{ id: number; likes: number }[]>(url)).body.find((item) => item.id === target.id)?.likes, 1);
  await reader.call(`/comments/${target.id}/report`, 'POST', { reason: 'Перевірка скарги' });
  assert.ok((await admin.call<{ items: Row[] }>('/manage/comments?status=reported')).body.items.some((item) => item.id === target.id));
});

test('відновлення пароля одноразове, блокування закриває доступ', async () => {
  const fresh = new Client();
  const email = 'fresh@kontur.test';
  assert.equal((await fresh.call('/auth/register', 'POST', { email, password: 'початковий-пароль', display_name: 'Нова' })).status, 200);
  await fresh.call('/auth/forgot', 'POST', { email });
  const token = await lastMail(email);
  assert.ok(token);
  assert.equal((await fresh.call('/auth/reset', 'POST', { token, password: 'зовсім-новий-пароль' })).status, 200);
  assert.equal((await fresh.call('/auth/reset', 'POST', { token, password: 'ще-один-новий-пароль' })).status, 404);
  assert.equal((await fresh.call('/me/state')).status, 401);
  assert.equal((await fresh.call('/auth/login', 'POST', { email, password: 'початковий-пароль' })).status, 401);
  assert.equal((await fresh.call('/auth/login', 'POST', { email, password: 'зовсім-новий-пароль' })).status, 200);
  const admin = await client('admin');
  const user = (await admin.call<{ items: { id: number }[] }>('/manage/users?q=fresh')).body.items[0];
  assert.ok(user);
  assert.equal((await admin.call(`/manage/users/${user.id}`, 'PATCH', { role: 'reader', is_blocked: true })).status, 200);
  assert.equal((await fresh.call('/me/state')).status, 401);
  assert.equal((await fresh.call('/auth/login', 'POST', { email, password: 'зовсім-новий-пароль' })).status, 403);
  assert.ok((await admin.call<{ total: number }>('/manage/audit')).body.total > 0);
});

test('підписка на лист підтверджується', async () => {
  const guest = await client();
  await guest.call('/newsletter', 'POST', { email: 'letter@kontur.test' });
  const token = await lastMail('letter@kontur.test');
  assert.equal((await guest.call('/newsletter/token', 'POST', { token })).status, 200);
  assert.equal((await db.query("SELECT 1 FROM newsletter_subscribers WHERE email = 'letter@kontur.test' AND confirmed_at IS NOT NULL")).rowCount, 1);
  assert.equal((await guest.call('/newsletter/token', 'POST', { token, stop: true })).status, 200);
  assert.equal((await guest.call('/newsletter/token', 'POST', { token })).status, 404);
});

test('зображення обробляються, версії тексту зберігаються', async () => {
  const admin = await client('admin');
  const reader = await client('reader');
  const image = await sharp({ create: { width: 1800, height: 1000, channels: 3, background: '#345' } }).png().toBuffer();
  const good = await admin.upload(image);
  assert.equal(good.status, 201);
  const picture = await fetch(`${base}/media/${good.body.key}-480.webp`);
  assert.equal(picture.status, 200);
  assert.match(picture.headers.get('cache-control') ?? '', /immutable/);
  assert.equal((await admin.upload(Buffer.from('<svg onload="alert(1)"/>'))).status, 400);
  assert.equal((await reader.upload(image)).status, 403);
  const { id, payload } = await draft(admin, 'versii-tekstu');
  assert.equal((await admin.call(`/manage/articles/${id}`, 'PATCH', { ...payload, cover_id: good.body.id, body: 'Новий текст матеріалу. '.repeat(5), version: 1 })).status, 200);
  const details = await admin.call<{ revisions: { body: string }[]; cover: { key: string } }>(`/manage/articles/${id}`);
  assert.equal(details.body.revisions[0]?.body, payload.body.trim());
  assert.equal(details.body.cover.key, good.body.key);
});

test('пошук у керуванні не розрізняє регістр кирилиці', async () => {
  const admin = await client('admin');
  for (const path of ['articles?q=', 'users?q=', 'comments?status=approved&q=', 'audit?q=']) {
    const name = path.startsWith('articles') ? 'Місто' : path.startsWith('audit') ? 'Головний' : path.startsWith('users') ? 'Ігор' : 'Марія';
    const totals = await Promise.all([name, name.toLowerCase(), name.toUpperCase()].map(async (word) => (await admin.call<{ total: number }>(`/manage/${path}${encodeURIComponent(word)}`)).body.total));
    assert.ok(totals[0] !== undefined && totals[0] > 0, path);
    assert.equal(new Set(totals).size, 1, path);
  }
});

test('пошук, SEO та адреси сторінок', async () => {
  const guest = await client();
  assert.ok((await guest.call<{ total: number }>(`/articles?q=${encodeURIComponent('перехрестя')}`)).body.total >= 1);
  for (const word of ['місто', 'Місто', 'МІСТО']) {
    const found = await guest.call<{ items: { slug: string }[] }>(`/articles?q=${encodeURIComponent(word)}`);
    assert.ok(found.body.items.some((item) => item.slug === 'misto-na-vidstani-kroku'));
  }
  const page = await fetch(`${base}/article/tysha-v-servernii`);
  const html = await page.text();
  assert.match(html, /<title>Тиша в серверній \| Контур<\/title>/);
  assert.match(html, /og:image/);
  assert.match(html, /application\/ld\+json/);
  assert.equal((await fetch(`${base}/article/nemaie`)).status, 404);
  assert.match(await (await fetch(`${base}/sitemap.xml`)).text(), /article\/tysha-v-servernii/);
  assert.match(await (await fetch(`${base}/rss.xml`)).text(), /<rss/);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
  assert.equal((await fetch(`${base}/media/..%2fdatabase.json`)).status === 200, false);
});

async function register(email: string) {
  const result = new Client();
  assert.equal((await result.call('/auth/register', 'POST', { email, password: 'надійний-пароль-1', display_name: 'Тестовий Читач' })).status, 200);
  return result;
}
const expireConfirmation = (email: string) => db.query("UPDATE auth_sessions SET confirmed_at = CURRENT_TIMESTAMP - INTERVAL '1 hour' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);
async function userId(email: string) {
  const row = (await db.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [email])).rows[0];
  assert.ok(row);
  return row.id;
}

test('пошта підтверджується й змінюється лише за посиланням', async () => {
  const email = 'mail-one@kontur.test', next = 'mail-two@kontur.test';
  const user = await register(email);
  const state = async () => (await user.call<{ user: { email: string; email_verified: boolean } }>('/auth/session')).body.user;
  assert.equal((await state()).email_verified, false);
  assert.equal((await user.call('/auth/verify', 'POST', { token: await lastMail(email) })).status, 200);
  assert.equal((await state()).email_verified, true);
  await expireConfirmation(email);
  assert.equal((await user.call('/account/email', 'POST', { email: next })).status, 428);
  assert.equal((await user.call('/account/confirm', 'POST', { password: 'не той' })).status, 400);
  assert.equal((await user.call('/account/confirm', 'POST', { password: 'надійний-пароль-1' })).status, 200);
  assert.equal((await user.call('/account/email', 'POST', { email: 'admin@kontur.test' })).status, 409);
  assert.equal((await user.call('/account/email', 'POST', { email: next })).status, 200);
  assert.equal((await state()).email, email);
  const token = await lastMail(next);
  assert.equal((await user.call('/auth/verify', 'POST', { token })).status, 200);
  assert.equal((await user.call('/auth/verify', 'POST', { token })).status, 404);
  assert.equal((await state()).email, next);
});

test('двофакторний вхід, резервні коди й повторне використання', async () => {
  const { totpCode } = (await import(new URL('../apps/backend/dist/auth/totp.js', import.meta.url).href)) as { totpCode: (secret: string, step: number) => string };
  assert.equal(totpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1), '287082');
  const email = 'mfa@kontur.test', password = 'надійний-пароль-1';
  const user = await register(email);
  const { secret } = (await user.call<{ secret: string }>('/account/mfa/setup', 'POST', {})).body;
  const stored = await db.query<{ totp_pending: string }>('SELECT totp_pending FROM users WHERE email = $1', [email]);
  assert.equal(stored.rows[0]?.totp_pending.includes(secret), false);
  const step = Math.floor(Date.now() / 30000);
  const enabled = await user.call<{ codes: string[] }>('/account/mfa/enable', 'POST', { code: totpCode(secret, step) });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.body.codes.length, 10);
  const other = new Client();
  const login = async () => (await other.call<{ challenge: string }>('/auth/login', 'POST', { email, password })).body.challenge;
  const challenge = await login();
  assert.ok(challenge);
  assert.equal((await other.call('/me/state')).status, 401);
  assert.equal((await other.call('/auth/login/mfa', 'POST', { challenge, code: totpCode(secret, step) })).status, 401);
  assert.equal((await other.call('/auth/login/mfa', 'POST', { challenge, code: totpCode(secret, step + 1) })).status, 200);
  assert.equal((await other.call('/me/state')).status, 200);
  assert.equal((await other.call('/auth/login/mfa', 'POST', { challenge, code: enabled.body.codes[0] })).status, 410);
  assert.equal((await other.call('/auth/login/mfa', 'POST', { challenge: await login(), code: enabled.body.codes[0] })).status, 200);
  const again = await login();
  assert.equal((await other.call('/auth/login/mfa', 'POST', { challenge: again, code: enabled.body.codes[0] })).status, 401);
  for (let index = 0; index < 4; index += 1) assert.equal((await other.call('/auth/login/mfa', 'POST', { challenge: again, code: '000000x' })).status, 401);
  assert.equal((await other.call('/auth/login/mfa', 'POST', { challenge: again, code: enabled.body.codes[1] })).status, 429);
  const admin = await client('admin');
  assert.equal((await admin.call(`/manage/users/${await userId(email)}/mfa`, 'DELETE', {})).status, 200);
  assert.equal((await other.call('/auth/login', 'POST', { email, password })).status, 200);
  assert.equal((await other.call('/me/state')).status, 200);
});

test('вхід зупиняється після п’яти невдач, події записуються', async () => {
  const email = 'locked@kontur.test';
  const user = await register(email);
  const attacker = await client();
  const wrong = await Promise.all(Array.from({ length: 8 }, () => attacker.call('/auth/login', 'POST', { email, password: 'хибний-пароль' })));
  assert.equal(wrong.filter((item) => item.status === 401).length, 5);
  assert.equal(wrong.filter((item) => item.status === 429).length, 3);
  assert.equal((await attacker.call('/auth/login', 'POST', { email, password: 'надійний-пароль-1' })).status, 429);
  const events = (await user.call<{ items: { kind: string }[] }>('/account/events')).body.items;
  assert.equal(events.filter((item) => item.kind === 'login_failed').length, 5);
  assert.equal((await attacker.call('/auth/register', 'POST', { email: 'weak@kontur.test', password: 'qwertyuiop', display_name: 'Слабкий' })).status, 400);
});

test('сеанси закриваються поодинці й лише власні', async () => {
  const email = 'devices@kontur.test';
  const first = await register(email);
  const second = new Client();
  await second.call('/auth/login', 'POST', { email, password: 'надійний-пароль-1' });
  const list = (await first.call<{ id: number; current: boolean }[]>('/auth/sessions')).body;
  assert.equal(list.length, 2);
  const foreign = list.find((item) => !item.current), own = list.find((item) => item.current);
  assert.ok(foreign && own);
  assert.equal((await (await client('reader')).call(`/auth/sessions/${foreign.id}`, 'DELETE', {})).status, 404);
  assert.equal((await first.call(`/auth/sessions/${own.id}`, 'DELETE', {})).status, 409);
  assert.equal((await first.call(`/auth/sessions/${foreign.id}`, 'DELETE', {})).status, 200);
  assert.equal((await second.call('/me/state')).status, 401);
});

test('експорт і видалення з відстрочкою знеособлюють акаунт', async () => {
  const email = 'leaving@kontur.test';
  const user = await register(email);
  const id = await userId(email);
  const url = '/articles/dvir-bez-znakiv/comments';
  await user.call(url, 'POST', { body: 'Коментар перед видаленням' });
  const copy = await user.call<{ comments: unknown[]; profile: { email: string } }>('/account/export');
  assert.equal(copy.body.comments.length, 1);
  assert.equal(copy.body.profile.email, email);
  assert.equal(JSON.stringify(copy.body).includes('password_hash'), false);
  assert.equal((await user.call('/account/deletion', 'POST', {})).status, 200);
  assert.equal((await user.call('/account/deletion', 'DELETE', {})).status, 200);
  assert.equal((await user.call('/account/deletion', 'POST', {})).status, 200);
  const { AccountService } = (await import(new URL('../apps/backend/dist/account/account.service.js', import.meta.url).href)) as { AccountService: unknown };
  const service = app.get<{ maintain: () => Promise<void> }>(AccountService);
  await service.maintain();
  assert.equal(await userId(email), id);
  await db.query("UPDATE users SET deletion_at = CURRENT_TIMESTAMP - INTERVAL '1 minute' WHERE id = $1", [id]);
  await service.maintain();
  const row = (await db.query<{ email: string; display_name: string }>('SELECT email, display_name FROM users WHERE id = $1', [id])).rows[0];
  assert.deepEqual(row, { email: `deleted-${id}@deleted.invalid`, display_name: 'Видалений користувач' });
  assert.equal((await db.query('SELECT 1 FROM comments WHERE user_id = $1', [id])).rowCount, 1);
  assert.equal((await user.call('/me/state')).status, 401);
  const admin = await client('admin');
  assert.equal((await admin.call(`/manage/users/${id}`, 'PATCH', { role: 'reader', is_blocked: false })).status, 409);
});

test('останнього редактора зберігає база', async () => {
  await assert.rejects(db.query("UPDATE users SET role = 'reader' WHERE email = 'admin@kontur.test'"), { code: '23514' });
  await assert.rejects(db.query("DELETE FROM users WHERE email = 'admin@kontur.test'"), { code: '23514' });
  const admin = await client('admin');
  assert.equal((await admin.call('/account/deletion', 'POST', {})).status, 409);
});

test('запрошення, блокування з причиною та журнал змін', async () => {
  const admin = await client('admin');
  const reader = await client('reader');
  const email = 'invited@kontur.test';
  assert.equal((await reader.call('/manage/invitations', 'POST', { email, role: 'admin' })).status, 403);
  assert.equal((await admin.call('/manage/invitations', 'POST', { email: 'reader@kontur.test', role: 'author' })).status, 409);
  assert.equal((await admin.call('/manage/invitations', 'POST', { email, role: 'author' })).status, 200);
  const token = await lastMail(email);
  const guest = new Client();
  assert.equal((await guest.call<{ email: string }>('/auth/invitation', 'POST', { token })).body.email, email);
  const accepted = await guest.call<{ user: { role: string; author_id: number } }>('/auth/invitation/accept', 'POST', { token, display_name: 'Новий Автор', password: 'надійний-пароль-1' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.user.role, 'author');
  assert.ok(accepted.body.user.author_id);
  assert.equal((await guest.call('/auth/invitation/accept', 'POST', { token, display_name: 'Ще раз', password: 'надійний-пароль-1' })).status, 404);
  const id = await userId(email);
  assert.equal((await admin.call(`/manage/users/${id}`, 'PATCH', { role: 'author', is_blocked: true, block_reason: 'спам' })).status, 200);
  const denied = await guest.call<{ message: string }>('/auth/login', 'POST', { email, password: 'надійний-пароль-1' });
  assert.equal(denied.status, 403);
  assert.match(denied.body.message, /спам/);
  const details = await admin.call<{ events: { kind: string; actor: string }[]; totp_secret?: string }>(`/manage/users/${id}`);
  assert.ok(details.body.events.some((item) => item.kind === 'blocked' && item.actor));
  assert.equal('totp_secret' in details.body, false);
  const audit = await admin.call<{ items: { details: string }[] }>(`/manage/audit?area=users&method=PATCH&q=${encodeURIComponent('спам')}`);
  assert.match(audit.body.items[0]?.details ?? '', /відкрито → заблоковано/);
});

test('відповідь на коментар надсилає один лист', async () => {
  const reader = await client('reader');
  const admin = await client('admin');
  const url = '/articles/tysha-v-servernii/comments';
  const created = await reader.call<{ id: number }>(url, 'POST', { body: 'Чекаю на відповідь редакції' });
  await admin.call('/manage/comments', 'PATCH', { ids: [created.body.id], status: 'approved' });
  const count = async () => {
    let total = 0;
    for (const name of await readdir(mailRoot)) if ((await readFile(path.join(mailRoot, name), 'utf8')).includes('Нова відповідь')) total += 1;
    return total;
  };
  const before = await count();
  const reply = await admin.call<{ id: number }>(url, 'POST', { body: 'Відповідь редакції', parent_id: created.body.id });
  assert.equal(await count(), before + 1);
  await admin.call('/manage/comments', 'PATCH', { ids: [reply.body.id], status: 'approved' });
  assert.equal(await count(), before + 1);
  await reader.call('/account/notifications', 'PATCH', { new_device: true, replies: false });
  await admin.call(url, 'POST', { body: 'Ще одна відповідь', parent_id: created.body.id });
  assert.equal(await count(), before + 1);
});

test('рекомендації враховують інтереси й не повторюють прочитане', async () => {
  type Item = { id: number; reason: string; category_slug: string };
  const load = async (viewer: Client) => (await viewer.call<{ feed: Item[]; recommended: Item[] }>('/me/library')).body;
  const user = await register('advice@kontur.test');
  const cold = await load(user);
  assert.equal(cold.feed.length, 0);
  assert.ok(cold.recommended.length > 3);
  assert.ok(cold.recommended.every((item) => ['Популярне цього тижня', 'Вибір із архіву'].includes(item.reason)));
  const article = (await user.call<{ id: number; category_slug: string }>('/articles/rynok-o-piatii')).body;
  await user.call('/me/bookmarks', 'POST', { article_id: article.id, on: true });
  await user.call('/articles/rynok-o-piatii/view', 'POST', {});
  const warm = await load(user);
  assert.ok(warm.recommended.every((item) => item.id !== article.id));
  assert.match(warm.recommended[0]?.reason ?? '', /^(Вас цікавить|Ви читаєте)/);
  const perCategory = new Map<string, number>();
  for (const item of warm.recommended) perCategory.set(item.category_slug, (perCategory.get(item.category_slug) ?? 0) + 1);
  assert.ok([...perCategory.values()].every((total) => total <= 3));
  const taxonomy = await user.call<{ categories: { id: number; slug: string }[] }>('/taxonomy');
  const category = taxonomy.body.categories.find((item) => item.slug === article.category_slug);
  assert.ok(category);
  await user.call('/me/follows', 'POST', { kind: 'category', id: category.id, on: true });
  const followed = await load(user);
  assert.ok(followed.feed.length > 0);
  assert.ok(followed.recommended.every((item) => item.category_slug !== article.category_slug));
});

test('аватар обробляється й видаляється', async () => {
  const reader = await client('reader');
  const image = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#345' } }).png().toBuffer();
  const saved = await reader.upload(image, '/account/avatar');
  assert.equal(saved.status, 200);
  const { user } = (await reader.call<{ user: { avatar_key: string } }>('/auth/session')).body;
  assert.equal((await fetch(`${base}/media/${user.avatar_key}-256.webp`)).status, 200);
  assert.equal((await reader.upload(Buffer.from('<svg/>'), '/account/avatar')).status, 400);
  assert.equal((await reader.call('/account/avatar', 'DELETE', {})).status, 200);
  assert.equal((await fetch(`${base}/media/${user.avatar_key}-256.webp`)).status, 404);
});

import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { root } from './database.ts';

interface Card { id: number; slug: string; cover: string | null }
interface Page { items: Card[]; pages: number; size: number }
interface Details extends Card { tags: { slug: string }[]; related: Card[] }
interface Home { featured: Card | null; latest: Card[]; popular: Card[] }

const origin = process.argv[2] ?? 'http://127.0.0.1:3001';
const target = path.join(root, 'apps/web/demo');
const read = async <T>(route: string): Promise<T> => {
  const response = await fetch(`${origin}/api${route}`);
  if (!response.ok) throw new Error(`${route}: ${response.status}`);
  return (await response.json()) as T;
};
const save = async (file: string, value: unknown) => {
  const full = path.join(target, 'api', file);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, JSON.stringify(value));
};
const collect = async (sort: string) => {
  const items: Card[] = [];
  let size = 9;
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const result = await read<Page>(`/articles?page=${page}${sort ? `&sort=${sort}` : ''}`);
    items.push(...result.items);
    pages = result.pages;
    size = result.size;
  }
  return { items, size };
};

await rm(target, { recursive: true, force: true });
const home = await read<Home>('/home');
await save('home.json', home);
await save('taxonomy.json', await read('/taxonomy'));
const { items: cards, size } = await collect('');
const order: Record<string, number[]> = {};
for (const sort of ['popular', 'short', 'oldest']) order[sort] = (await collect(sort)).items.map((item) => item.id);
const tags: Record<string, number[]> = {};
const covers = new Set<string>();
const keep = (card: Card | null) => { if (card?.cover) covers.add(card.cover); };
[home.featured, ...home.latest, ...home.popular, ...cards].forEach(keep);
for (const card of cards) {
  const details = await read<Details>(`/articles/${encodeURIComponent(card.slug)}`);
  details.related.forEach(keep);
  for (const tag of details.tags) (tags[tag.slug] ??= []).push(card.id);
  await save(`articles/${card.slug}.json`, details);
  await save(`comments/${card.slug}.json`, await read(`/articles/${encodeURIComponent(card.slug)}/comments`));
}
await save('list.json', { size, cards, order, tags });
await mkdir(path.join(target, 'media'), { recursive: true });
for (const key of covers)
  for (const width of [480, 960, 1600]) {
    const file = `${key}-${width}.webp`;
    const source = path.join(root, '.local/media', file);
    if (existsSync(source)) await copyFile(source, path.join(target, 'media', file));
  }

interface Account { email: string; password: string; role: string }
const accounts = (JSON.parse(await readFile(path.join(root, 'data/demo-accounts.json'), 'utf8')) as Account[]).filter((item, index, all) => all.findIndex((other) => other.role === item.role) === index);
const day = (offset: number) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
const routes = ['/auth/session', '/account', '/account/events', '/auth/sessions', '/me/state', '/me/library', '/manage/overview', '/manage/articles', '/manage/comments', '/manage/media', '/manage/labs', '/manage/labs/schema', '/manage/users', '/manage/invitations', '/manage/audit', `/manage/calendar?month=${day(0).slice(0, 7)}`, `/manage/analytics?from=${day(29)}&to=${day(0)}`];
const fileOf = (route: string) => route.split('?')[0]!.slice(1).replace(/[^a-zA-Z0-9-]/g, '_');
const users: Record<string, { email: string; password: string; role: string }> = {};
for (const account of accounts) {
  const login = await fetch(`${origin}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ email: account.email, password: account.password }) });
  if (!login.ok) throw new Error(`${account.email}: ${login.status}`);
  const cookie = login.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');
  users[account.role] = account;
  const take = async (route: string, file = fileOf(route)) => {
    const response = await fetch(`${origin}/api${route}`, { headers: { cookie } });
    if (!response.ok) return undefined;
    const value: unknown = await response.json();
    await save(`user/${account.role}/${file}.json`, value);
    return value;
  };
  for (const route of routes) await take(route);
  const own = (await take('/manage/articles?size=100', 'manage_articles_all')) as { items: { id: number }[] } | undefined;
  for (const item of own?.items ?? []) await take(`/manage/articles/${item.id}`);
  const people = (await take('/manage/users?size=100', 'manage_users_all')) as { items: { id: number }[] } | undefined;
  for (const item of people?.items ?? []) await take(`/manage/users/${item.id}`);
  const labs = (await take('/manage/labs')) as { stage: number; id: number }[] | undefined;
  for (const item of labs ?? []) await take(`/manage/labs/run?stage=${item.stage}&query=${item.id}`, `manage_labs_run_${item.stage}-${item.id}`);
}
await save('accounts.json', users);
console.log(`Знімок: ${cards.length} статей, ${covers.size} обкладинок`);

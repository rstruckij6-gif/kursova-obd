import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { root, startDatabase } from './database.ts';

const candidates = [process.env.PG_DUMP, 'C:/Program Files/pgAdmin 4/runtime/pg_dump.exe', ...[18, 17].map((version) => `C:/Program Files/PostgreSQL/${version}/bin/pg_dump.exe`)];
const executable = candidates.find((item): item is string => Boolean(item) && existsSync(item ?? ''));
if (!executable) throw new Error('Не знайдено pg_dump. Встановіть pgAdmin або задайте змінну PG_DUMP');
const folder = path.join(root, '.local/backups');
await mkdir(folder, { recursive: true });
const external = process.env.DATABASE_URL;
const database = external ? { url: external, stop: () => undefined } : await startDatabase();
try {
  const url = new URL(database.url);
  const name = `kontur-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`;
  const result = spawnSync(executable, ['-h', url.hostname, '-p', url.port || '5432', '-U', url.username, '-Fc', '-f', name, url.pathname.slice(1)], {
    cwd: folder,
    windowsHide: true,
    encoding: 'utf8',
    env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) },
  });
  if (result.status !== 0) throw new Error(`Копію не створено: ${result.stderr}`);
  const copies = (await readdir(folder)).filter((item) => /^kontur-.*\.dump$/.test(item)).sort();
  for (const item of copies.slice(0, -14)) await unlink(path.join(folder, item));
  console.log(`Створено ${path.join('.local/backups', name)}`);
} finally {
  database.stop();
}

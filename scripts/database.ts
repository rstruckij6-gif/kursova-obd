import fs from 'node:fs/promises';
import { closeSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

export const root = path.resolve(import.meta.dirname, '..');

export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}
export interface RunningDatabase {
  url: string;
  stop: () => void;
}

function shortPath(folder: string): string {
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', '$fso = New-Object -ComObject Scripting.FileSystemObject; $fso.GetFolder($env:KONTUR_PATH).ShortPath'],
    { windowsHide: true, encoding: 'utf8', env: { ...process.env, KONTUR_PATH: folder } },
  );
  const value = result.stdout.trim();
  if (result.status !== 0 || !value || /[^\x00-\x7f]/.test(value))
    throw new Error('Для PostgreSQL потрібен короткий шлях Windows. Перенесіть проєкт у папку з латинською назвою.');
  return value;
}

function run(executable: string, args: string[], log: string) {
  const descriptor = openSync(log, 'a');
  try {
    const result = spawnSync(executable, args, {
      windowsHide: true,
      cwd: path.dirname(executable),
      stdio: ['ignore', descriptor, descriptor],
      timeout: 90000,
    });
    if (result.status !== 0)
      throw new Error(`PostgreSQL не запустився: ${result.error?.message ?? readFileSync(log, 'utf8').slice(-1500)}`);
  } finally {
    closeSync(descriptor);
  }
}

async function connectWithRetry(ensureRunning: () => void, config: DatabaseConfig): Promise<pg.Client> {
  let failure: unknown;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const client = new pg.Client({ ...config, database: 'postgres' });
    client.on('error', () => undefined);
    try {
      ensureRunning();
      await client.connect();
      await client.query('SELECT 1');
      return client;
    } catch (error) {
      failure = error;
      await client.end().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw failure;
}

async function readConfig(file: string, test: boolean): Promise<DatabaseConfig> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as DatabaseConfig;
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    const config: DatabaseConfig = {
      host: '127.0.0.1',
      port: test ? 55444 : 55435,
      user: 'postgres',
      password: randomBytes(24).toString('hex'),
      database: 'kontur_media',
    };
    await fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
    return config;
  }
}

export async function startDatabase({ test = false } = {}): Promise<RunningDatabase> {
  if (process.platform !== 'win32' || process.arch !== 'x64')
    throw new Error('Вбудований PostgreSQL працює лише на Windows x64');
  const binaries = await import('@embedded-postgres/windows-x64');
  const state = path.join(root, '.local', test ? 'tests' : '');
  await fs.mkdir(state, { recursive: true });
  const config = await readConfig(path.join(state, 'database.json'), test);
  const native = shortPath(path.dirname(binaries.pg_ctl));
  const folder = shortPath(state);
  const log = path.join(folder, 'setup.log');
  const data = path.join(folder, 'pgdata');
  const control = path.join(native, 'pg_ctl.exe');
  try {
    await fs.access(path.join(data, 'PG_VERSION'));
  } catch {
    const secret = path.join(folder, 'init-password');
    await fs.writeFile(secret, config.password, { mode: 0o600 });
    try {
      run(path.join(native, 'initdb.exe'), ['-D', data, '-U', config.user, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C', `--pwfile=${secret}`], log);
    } finally {
      await fs.unlink(secret);
    }
  }
  let started = false;
  const ensureRunning = () => {
    if (spawnSync(control, ['-D', data, 'status'], { windowsHide: true }).status === 0) return;
    run(control, ['-D', data, '-l', path.join(folder, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${config.port}`, '-w', 'start'], log);
    started = true;
  };
  const admin = await connectWithRetry(ensureRunning, config);
  try {
    if (test) await admin.query(`DROP DATABASE IF EXISTS ${config.database} WITH (FORCE)`);
    const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [config.database]);
    if (!existing.rowCount) await admin.query(`CREATE DATABASE ${config.database}`);
  } finally {
    await admin.end();
  }
  return {
    url: `postgresql://${config.user}:${config.password}@${config.host}:${config.port}/${config.database}?sslmode=disable&connect_timeout=5`,
    stop: () => {
      if (started) spawnSync(control, ['-D', data, '-m', 'fast', '-w', 'stop'], { windowsHide: true });
    },
  };
}

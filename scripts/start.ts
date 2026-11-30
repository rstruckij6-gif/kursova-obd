import { startDatabase, type RunningDatabase } from './database.ts';
import { build, migrate } from './runtime.ts';
import { seed } from './seed.ts';

interface Application {
  listen: (port: number, host: string) => Promise<unknown>;
  close: () => Promise<void>;
}
interface BackendModule {
  createApplication: (options: { connectionString: string; devOrigin?: string }) => Promise<Application>;
}
let database: RunningDatabase | undefined;
let app: Application | undefined;
let closing = false;

async function stop() {
  if (closing) return;
  closing = true;
  try {
    await app?.close();
  } finally {
    database?.stop();
  }
}
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void stop().then(() => process.exit(0)));

try {
  await build();
  database = await startDatabase();
  await migrate(database.url);
  await seed(database.url);
  const entry = new URL('../apps/backend/dist/application.js', import.meta.url).href;
  const backend = (await import(entry)) as BackendModule;
  app = await backend.createApplication({
    connectionString: database.url,
    devOrigin: process.env.KONTUR_DEV === '1' ? 'http://127.0.0.1:5174' : undefined,
  });
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port, '127.0.0.1');
  console.log(`Контур: http://127.0.0.1:${port}`);
  console.log('Дані зберігаються між запусками. Для зупинки натисніть Ctrl+C.');
} catch (error) {
  console.error('Запуск не виконано:', error instanceof Error ? error.message : error);
  await stop();
  process.exitCode = 1;
}

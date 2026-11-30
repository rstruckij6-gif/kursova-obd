import { createApplication } from './application.js';

const connectionString = process.env.DATABASE_URL;
const publicOrigin = process.env.PUBLIC_ORIGIN;
if (!connectionString) throw new Error('Потрібна змінна DATABASE_URL');
if (process.env.NODE_ENV === 'production' && !publicOrigin) throw new Error('Потрібна змінна PUBLIC_ORIGIN, наприклад https://example.com');
const app = await createApplication({
  connectionString,
  publicOrigin,
  trustProxy: process.env.TRUST_PROXY === '1',
  accessLog: process.env.NODE_ENV === 'production',
  ...(process.env.MEDIA_ROOT ? { mediaRoot: process.env.MEDIA_ROOT } : {}),
  ...(process.env.MAIL_ROOT ? { mailRoot: process.env.MAIL_ROOT } : {}),
});
await app.listen(Number(process.env.PORT ?? 3001), process.env.HOST ?? '127.0.0.1');
app.enableShutdownHooks();

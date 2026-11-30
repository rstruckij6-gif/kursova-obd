import 'reflect-metadata';
import compress from '@fastify/compress';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { map } from 'rxjs';
import { AppModule } from './app.module.js';
import { ApiErrorFilter } from './common/api-error.filter.js';
import { cookie } from './common/cookies.js';
import { serialize } from './common/serialization.js';
import { HttpError } from './common/validation.js';
import type { PlatformOptions } from './platform/options.js';
import { PagesService } from './platform/pages.service.js';
import { ResponseCache } from './platform/response-cache.js';
import { PrismaService } from './prisma/prisma.service.js';

export type ApplicationOptions = Partial<PlatformOptions> & { connectionString: string };
const policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
const sensitive = /^\/api\/(auth\/(login|register|forgot|reset|password|verify|invitation)|account\/(confirm|email)|newsletter)/;
const pageRoutes = ['/', '/feed', '/feed/:slug', '/article/:slug', '/author/:slug', '/authors', '/about', '/rules', '/privacy', '/account', '/reset', '/newsletter', '/verify', '/invite', '/settings', '/settings/*', '/me', '/me/*', '/manage', '/manage/*'];

export async function createApplication(input: ApplicationOptions) {
  const project = path.resolve(import.meta.dirname, '../../..');
  const options: PlatformOptions = {
    webRoot: path.join(project, 'apps/web/dist'),
    mediaRoot: path.join(project, '.local/media'),
    mailRoot: path.join(project, '.local/mail'),
    trustProxy: false,
    cacheSeconds: 15,
    authLimit: 10,
    requestLimit: 600,
    accessLog: false,
    ...input,
  };
  const publicUrl = options.publicOrigin ? new URL(options.publicOrigin) : undefined;
  const secure = publicUrl?.protocol === 'https:' ? '; Secure' : '';
  await mkdir(options.mediaRoot, { recursive: true });
  const adapter = new FastifyAdapter({ bodyLimit: 120000, logger: false, trustProxy: options.trustProxy, requestTimeout: 30000, keepAliveTimeout: 65000 });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.register(options), adapter, { logger: false, bodyParser: false, abortOnError: false });
  const fastify = adapter.getInstance();
  const cache = app.get(ResponseCache);
  const pages = app.get(PagesService);
  const db = app.get(PrismaService);
  const originOf = (host: string) => options.publicOrigin ?? `http://${host}`;

  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser('application/json', { parseAs: 'buffer', bodyLimit: 120000 }, (_request, body, done) => {
    try {
      const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(typeof body === 'string' ? Buffer.from(body) : body));
      done(null, value);
    } catch {
      done(new HttpError(400, 'Некоректний формат запиту'));
    }
  });
  fastify.addHook('onRequest', async (request, reply) => {
    const host = request.headers.host ?? '';
    const pathname = request.url.split('?')[0] ?? '/';
    reply
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'strict-origin-when-cross-origin')
      .header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
      .header('Cross-Origin-Opener-Policy', 'same-origin')
      .header('Content-Security-Policy', policy);
    if (secure) reply.header('Strict-Transport-Security', 'max-age=31536000');
    if (pathname === '/api/health') return;
    const allowed = publicUrl ? host === publicUrl.host : /^(localhost|127\.0\.0\.1):\d+$/.test(host);
    if (!allowed) throw new HttpError(403, 'Невідома адреса сайту');
    if (!cookie(request, 'kontur_visitor') && !pathname.startsWith('/assets/') && !pathname.startsWith('/media/') && (pathname === '/api/session' || !pathname.startsWith('/api/')))
      reply.header('Set-Cookie', `kontur_visitor=${randomBytes(24).toString('hex')}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure}`);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const origin = request.headers.origin;
      if (origin !== originOf(host) && (!options.devOrigin || origin !== options.devOrigin)) throw new HttpError(403, 'Запит має надійти зі сторінки сайту');
      const type = request.headers['content-type'] ?? '';
      if (!type.startsWith('application/json') && !((pathname === '/api/manage/media' || pathname === '/api/account/avatar') && type.startsWith('multipart/form-data'))) throw new HttpError(415, 'Потрібен формат JSON');
    }
    const cached = await cache.respond(request, reply);
    if (cached) return cached;
    if (pathname.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
  });
  fastify.addHook('onSend', async (request, reply, payload) => {
    if (request.method !== 'GET' && reply.statusCode < 300 && request.url.startsWith('/api/manage/')) cache.clear();
    await cache.store(request, reply, payload);
    return payload;
  });
  fastify.addHook('onResponse', async (request, reply) => {
    const write = request.method !== 'GET' && request.method !== 'HEAD';
    const pathname = request.url.split('?')[0] ?? '/';
    if (write && reply.statusCode < 300 && pathname.startsWith('/api/manage/')) {
      await db.$executeRaw`INSERT INTO audit_log(user_id, action, details, ip) VALUES (${request.authUser?.id ?? null}, ${`${request.method} ${pathname.slice(11)}`.slice(0, 200)}, ${(request.auditNote ?? '').slice(0, 500)}, ${request.ip})`.catch(() => undefined);
    }
    if (options.accessLog)
      console.log(JSON.stringify({ time: new Date().toISOString(), method: request.method, path: pathname, status: reply.statusCode, ms: Math.round(reply.elapsedTime) }));
  });
  await fastify.register(rateLimit, {
    global: true,
    timeWindow: '1 minute',
    max: (request) => (sensitive.test(request.url) ? options.authLimit : options.requestLimit),
    keyGenerator: (request) => `${sensitive.test(request.url) ? 'auth' : 'all'}:${request.ip}`,
    allowList: (request) => request.url === '/api/health' || request.url.startsWith('/assets/') || request.url.startsWith('/media/'),
    errorResponseBuilder: (_request, context) => new HttpError(429, `Забагато запитів. Повторіть за ${Math.ceil(context.ttl / 1000)} с`),
  });
  await fastify.register(compress, { global: true, threshold: 1024, encodings: ['br', 'gzip'] });
  await fastify.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 4 } });
  for (const route of pageRoutes)
    fastify.get(route, async (request, reply) => {
      const pathname = decodeURI(request.url.split('?')[0] ?? '/');
      const page = await pages.render(pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname, originOf(request.headers.host ?? ''));
      return reply.code(page.status).type('text/html; charset=utf-8').header('Cache-Control', 'no-cache').send(page.html);
    });
  fastify.get('/robots.txt', async (request, reply) => reply.type('text/plain').send(`User-agent: *\nDisallow: /manage\nDisallow: /me\nDisallow: /api\nSitemap: ${originOf(request.headers.host ?? '')}/sitemap.xml\n`));
  fastify.get('/sitemap.xml', async (request, reply) => reply.type('application/xml').send(await pages.sitemap(originOf(request.headers.host ?? ''))));
  fastify.get('/rss.xml', async (request, reply) => reply.type('application/rss+xml; charset=utf-8').send(await pages.rss(originOf(request.headers.host ?? ''))));
  app.useGlobalFilters(new ApiErrorFilter());
  app.useGlobalInterceptors({ intercept: (_context, next) => next.handle().pipe(map(serialize)) });
  app.useStaticAssets({ root: path.join(options.webRoot, 'assets'), prefix: '/assets/', wildcard: false, immutable: true, maxAge: '365d', decorateReply: false });
  app.useStaticAssets({ root: options.mediaRoot, prefix: '/media/', immutable: true, maxAge: '365d', decorateReply: false });
  try {
    await app.init();
    await db.$connect();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}

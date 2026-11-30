import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { PLATFORM, type PlatformOptions } from './options.js';

interface Entry {
  type: string;
  etag: string;
  plain: Buffer;
  brotli?: Buffer;
  gzip?: Buffer;
  freshUntil: number;
  staleUntil: number;
}
interface Leader {
  generation: number;
  wait: Promise<void>;
  release: () => void;
}
const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);
const apiPattern = /^\/api\/(home|taxonomy|articles(\/[a-z0-9-]+)?)$/;
const pagePattern = /^\/(?!api\/|assets\/|media\/|manage|me(\/|$))[^.]*$/;
const maxEntries = 500;
const staleMilliseconds = 120000;

@Injectable()
export class ResponseCache {
  private readonly entries = new Map<string, Entry>();
  private readonly leaders = new Map<string, Leader>();
  private generation = 0;
  constructor(@Inject(PLATFORM) private readonly options: PlatformOptions) {}

  clear() {
    this.generation += 1;
    this.entries.clear();
  }
  private cacheable(request: FastifyRequest) {
    if (request.method !== 'GET' || !this.options.cacheSeconds || request.url.length > 400) return false;
    const pathname = request.url.split('?')[0] ?? '/';
    return apiPattern.test(pathname) || (pagePattern.test(pathname) && !request.url.includes('?'));
  }
  private send(request: FastifyRequest, reply: FastifyReply, entry: Entry) {
    reply.header('ETag', entry.etag).header('Vary', 'Accept-Encoding').header('Cache-Control', 'public, max-age=0, must-revalidate').header('X-Cache', 'HIT').type(entry.type);
    if (request.headers['if-none-match'] === entry.etag) return reply.code(304).send();
    const accepted = request.headers['accept-encoding'] ?? '';
    if (entry.brotli && /\bbr\b/.test(accepted)) return reply.header('Content-Encoding', 'br').send(entry.brotli);
    if (entry.gzip && /\bgzip\b/.test(accepted)) return reply.header('Content-Encoding', 'gzip').send(entry.gzip);
    return reply.send(entry.plain);
  }
  async respond(request: FastifyRequest, reply: FastifyReply) {
    if (!this.cacheable(request)) return undefined;
    const now = Date.now();
    const entry = this.entries.get(request.url);
    if (entry && now < entry.freshUntil) return this.send(request, reply, entry);
    const leader = this.leaders.get(request.url);
    if (entry && now < entry.staleUntil && leader) return this.send(request, reply, entry);
    if (leader) {
      await Promise.race([leader.wait, new Promise((resolve) => setTimeout(resolve, 3000).unref())]);
      const ready = this.entries.get(request.url);
      return ready ? this.send(request, reply, ready) : undefined;
    }
    let release = () => {};
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const current = { generation: this.generation, wait, release };
    this.leaders.set(request.url, current);
    reply.raw.once('close', () => this.finish(request.url, current));
    return undefined;
  }
  private finish(url: string, leader: Leader) {
    if (this.leaders.get(url) === leader) this.leaders.delete(url);
    leader.release();
  }
  async store(request: FastifyRequest, reply: FastifyReply, payload: unknown) {
    const leader = this.leaders.get(request.url);
    if (!leader || typeof payload !== 'string' || reply.statusCode !== 200 || reply.getHeader('X-Cache')) return;
    const plain = Buffer.from(payload);
    const now = Date.now();
    const entry: Entry = {
      type: String(reply.getHeader('content-type') ?? 'application/json; charset=utf-8'),
      etag: `"${createHash('sha1').update(plain).digest('base64url')}"`,
      plain,
      freshUntil: now + this.options.cacheSeconds * 1000,
      staleUntil: now + this.options.cacheSeconds * 1000 + staleMilliseconds,
    };
    [entry.brotli, entry.gzip] = await Promise.all([
      compressBrotli(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
      compressGzip(plain),
    ]);
    if (leader.generation === this.generation) {
      this.entries.delete(request.url);
      this.entries.set(request.url, entry);
      const oldest = this.entries.keys().next().value;
      if (this.entries.size > maxEntries && oldest) this.entries.delete(oldest);
    }
    this.finish(request.url, leader);
  }
}

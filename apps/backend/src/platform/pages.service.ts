import { Inject, Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';
import { PLATFORM, type PlatformOptions } from './options.js';

interface PageMeta {
  title: string;
  description: string;
  image?: string;
  published?: Date | null;
  modified?: Date;
  author?: string;
  content?: string;
  status?: number;
}
const escape = (value: string) => value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const site = 'Контур';
const summary = 'Медіа про місто, технології, культуру, науку та економіку';
const fixed: Record<string, PageMeta> = {
  '/': { title: `${site}: медіа про зміни`, description: summary },
  '/feed': { title: 'Матеріали', description: 'Усі матеріали редакції' },
  '/authors': { title: 'Автори', description: 'Люди, які створюють «Контур»' },
  '/about': { title: 'Про редакцію', description: 'Як працює «Контур»' },
  '/rules': { title: 'Правила спільноти', description: 'Правила коментування' },
  '/privacy': { title: 'Конфіденційність', description: 'Які дані ми зберігаємо' },
  '/account': { title: 'Акаунт', description: 'Вхід і реєстрація' },
  '/reset': { title: 'Новий пароль', description: 'Відновлення доступу' },
  '/verify': { title: 'Підтвердження пошти', description: 'Підтвердження адреси' },
  '/invite': { title: 'Запрошення', description: 'Запрошення до редакції' },
  '/newsletter': { title: 'Підписка', description: 'Недільний лист редакції' },
};

@Injectable()
export class PagesService {
  private template?: Promise<string>;
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PLATFORM) private readonly options: PlatformOptions,
  ) {}

  private async meta(pathname: string): Promise<PageMeta> {
    const page = fixed[pathname];
    if (page) return page;
    if (/^\/(manage|me|settings)(\/|$)/.test(pathname)) return { title: 'Кабінет', description: summary };
    const [, kind, slug] = /^\/(article|author|feed)\/([a-z0-9-]+)$/.exec(pathname) ?? [];
    if (kind === 'article' && slug) {
      const article = await this.db.article.findFirst({ where: { slug, status: 'published' }, include: { author: true, cover: true } });
      if (article)
        return {
          title: article.title,
          description: article.lead,
          image: article.cover ? `/media/${article.cover.key}-1600.webp` : undefined,
          published: article.published_at,
          modified: article.updated_at,
          author: article.author.full_name,
          content: `<article><h1>${escape(article.title)}</h1><p>${escape(article.lead)}</p>${article.body.split(/\n{2,}/).map((block) => `<p>${escape(block)}</p>`).join('')}</article>`,
        };
    }
    if (kind === 'author' && slug) {
      const author = await this.db.author.findUnique({ where: { slug } });
      if (author) return { title: author.full_name, description: author.bio };
    }
    if (kind === 'feed' && slug) {
      const category = await this.db.category.findUnique({ where: { slug } });
      if (category) return { title: category.name, description: category.description };
    }
    return { title: 'Сторінку не знайдено', description: summary, status: 404 };
  }

  async render(pathname: string, origin: string) {
    this.template ??= readFile(path.join(this.options.webRoot, 'index.html'), 'utf8');
    const meta = await this.meta(pathname);
    const url = escape(origin + pathname);
    const image = escape(origin + (meta.image ?? '/media/misto-na-vidstani-kroku-1600.webp'));
    const article = meta.published !== undefined;
    const tags = [
      `<meta name="description" content="${escape(meta.description)}">`,
      `<link rel="canonical" href="${url}">`,
      `<link rel="alternate" type="application/rss+xml" title="${site}" href="/rss.xml">`,
      `<meta property="og:site_name" content="${site}">`,
      `<meta property="og:locale" content="uk_UA">`,
      `<meta property="og:type" content="${article ? 'article' : 'website'}">`,
      `<meta property="og:title" content="${escape(meta.title)}">`,
      `<meta property="og:description" content="${escape(meta.description)}">`,
      `<meta property="og:url" content="${url}">`,
      `<meta property="og:image" content="${image}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
      ...(meta.status === 404 || /^\/(manage|me|account|reset|newsletter)/.test(pathname) ? ['<meta name="robots" content="noindex">'] : []),
      ...(article
        ? [`<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article', headline: meta.title, description: meta.description, datePublished: meta.published, dateModified: meta.modified, author: { '@type': 'Person', name: meta.author }, image: origin + (meta.image ?? '/media/misto-na-vidstani-kroku-1600.webp') }).replaceAll('<', '\\u003c')}</script>`]
        : []),
    ].join('');
    const html = (await this.template)
      .replace(/<meta name="description"[^>]*>/, '')
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(pathname === '/' ? meta.title : `${meta.title} | ${site}`)}</title>${tags}`)
      .replace('<div id="root"></div>', () => `<div id="root"></div>${meta.content ? `<noscript>${meta.content}</noscript>` : ''}`);
    return { html, status: meta.status ?? 200 };
  }

  private published(take: number) {
    return this.db.article.findMany({ where: { status: 'published' }, orderBy: { published_at: 'desc' }, take, select: { slug: true, title: true, lead: true, published_at: true, updated_at: true } });
  }
  async sitemap(origin: string) {
    const [articles, authors, categories] = await Promise.all([this.published(5000), this.db.author.findMany({ where: { is_active: true } }), this.db.category.findMany()]);
    const urls = [
      ...['/', '/feed', '/authors', '/about', '/rules', '/privacy'].map((item) => ({ path: item, date: undefined })),
      ...articles.map((item) => ({ path: `/article/${item.slug}`, date: item.updated_at })),
      ...authors.map((item) => ({ path: `/author/${item.slug}`, date: undefined })),
      ...categories.map((item) => ({ path: `/feed/${item.slug}`, date: undefined })),
    ];
    return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((item) => `<url><loc>${escape(origin + item.path)}</loc>${item.date ? `<lastmod>${item.date.toISOString()}</lastmod>` : ''}</url>`).join('')}</urlset>`;
  }
  async rss(origin: string) {
    const items = await this.published(30);
    return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${site}</title><link>${escape(origin)}</link><description>${summary}</description><language>uk</language>${items.map((item) => `<item><title>${escape(item.title)}</title><link>${escape(`${origin}/article/${item.slug}`)}</link><guid>${escape(`${origin}/article/${item.slug}`)}</guid><description>${escape(item.lead)}</description><pubDate>${item.published_at?.toUTCString() ?? ''}</pubDate></item>`).join('')}</channel></rss>`;
  }
}

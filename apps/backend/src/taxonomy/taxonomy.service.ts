import { Inject, Injectable } from '@nestjs/common';
import { flag, HttpError, integer, object, slug, text } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type TaxonomyKind = 'authors' | 'categories' | 'tags' | 'briefs';
export function taxonomyKind(value: string): TaxonomyKind {
  if (value === 'authors' || value === 'categories' || value === 'tags' || value === 'briefs') return value;
  throw new HttpError(404, 'Довідник не знайдено');
}

@Injectable()
export class TaxonomyService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async all() {
    const [categories, tags, authors, briefs] = await Promise.all([
      this.db.$queryRaw`SELECT c.*, COUNT(a.id)::INT AS total FROM categories c LEFT JOIN articles a ON a.category_id = c.id AND a.status = 'published' GROUP BY c.id ORDER BY c.id`,
      this.db.$queryRaw`SELECT t.*, COUNT(a.id)::INT AS total FROM tags t LEFT JOIN article_tags x ON x.tag_id = t.id LEFT JOIN articles a ON a.id = x.article_id AND a.status = 'published' GROUP BY t.id ORDER BY t.name`,
      this.db.$queryRaw`SELECT w.id, w.full_name, w.slug, w.position, w.bio, w.is_active, COUNT(a.id)::INT AS total, COALESCE(SUM(a.views_count), 0)::INT AS views
        FROM authors w LEFT JOIN articles a ON a.author_id = w.id AND a.status = 'published' GROUP BY w.id ORDER BY w.full_name`,
      this.db.$queryRaw`SELECT id, title, body, published_at FROM briefs ORDER BY published_at DESC LIMIT 50`,
    ]);
    return { categories, tags, authors, briefs };
  }
  async save(kind: TaxonomyKind, input: unknown, id?: number) {
    const body = object(input);
    if (kind === 'briefs') {
      const title = text(body.title, 'title', 160, 3), content = text(body.body, 'body', 600, 0);
      const rows = id
        ? await this.db.$queryRaw<{ id: number }[]>`UPDATE briefs SET title = ${title}, body = ${content} WHERE id = ${id} RETURNING id`
        : await this.db.$queryRaw<{ id: number }[]>`INSERT INTO briefs(title, body) VALUES (${title}, ${content}) RETURNING id`;
      if (!rows[0]) throw new HttpError(404, 'Запис не знайдено');
      return rows[0];
    }
    if (kind === 'tags') {
      const data = { name: text(body.name, 'name', 40, 2), slug: text(slug(body.slug), 'slug', 60) };
      return id ? this.db.tag.update({ where: { id }, data }) : this.db.tag.create({ data });
    }
    if (kind === 'categories') {
      const data = { name: text(body.name, 'name', 60, 2), slug: text(slug(body.slug), 'slug', 80), description: text(body.description, 'description', 240, 0), hue: integer(body.hue, 'hue', 0, 359) };
      return id ? this.db.category.update({ where: { id }, data }) : this.db.category.create({ data });
    }
    const data = { full_name: text(body.full_name, 'full_name', 100, 2), slug: slug(body.slug), position: text(body.position, 'position', 100, 2), bio: text(body.bio, 'bio', 2000, 0), is_active: flag(body.is_active, 'is_active') };
    return id ? this.db.author.update({ where: { id }, data }) : this.db.author.create({ data });
  }
  async remove(kind: TaxonomyKind, id: number) {
    if (kind === 'briefs') await this.db.$executeRaw`DELETE FROM briefs WHERE id = ${id}`;
    else if (kind === 'tags') await this.db.tag.delete({ where: { id } });
    else if (kind === 'categories') await this.db.category.delete({ where: { id } });
    else await this.db.author.delete({ where: { id } });
    return { ok: true };
  }
}

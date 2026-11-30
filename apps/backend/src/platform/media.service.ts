import { Inject, Injectable } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import type { AuthUser } from '../auth/auth.service.js';
import { HttpError, object, text } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PLATFORM, type PlatformOptions } from './options.js';

const widths = [480, 960, 1600];
@Injectable()
export class MediaService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PLATFORM) private readonly options: PlatformOptions,
  ) {}
  async upload(data: Buffer, name: string, user: AuthUser) {
    const image = sharp(data, { limitInputPixels: 50000000, failOn: 'error' }).rotate();
    const info = await image.metadata().catch(() => null);
    if (!info?.width || !info.height || !['jpeg', 'png', 'webp', 'avif', 'heif'].includes(info.format ?? ''))
      throw new HttpError(400, 'Файл не є зображенням JPEG, PNG, WebP або AVIF');
    const key = `u-${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
    const files = await Promise.all(widths.map(async (width) => ({ width, body: await image.clone().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer() })))
      .catch(() => { throw new HttpError(400, 'Не вдалося прочитати зображення'); });
    await mkdir(this.options.mediaRoot, { recursive: true });
    await Promise.all(files.map((file) => writeFile(path.join(this.options.mediaRoot, `${key}-${file.width}.webp`), file.body)));
    return this.db.media.create({ data: { key, alt: name.replace(/\.[^.]*$/, '').slice(0, 200), width: info.width, height: info.height, uploaded_by: user.id } });
  }
  list() {
    return this.db.media.findMany({ orderBy: { id: 'desc' }, take: 60 });
  }
  async describe(id: number, input: unknown, user: AuthUser) {
    const body = object(input);
    const item = await this.db.media.findUnique({ where: { id } });
    if (!item || (user.role !== 'admin' && item.uploaded_by !== user.id)) throw new HttpError(404, 'Зображення не знайдено');
    return this.db.media.update({ where: { id }, data: { alt: text(body.alt, 'alt', 200, 0), credit: text(body.credit, 'credit', 120, 0) } });
  }
}

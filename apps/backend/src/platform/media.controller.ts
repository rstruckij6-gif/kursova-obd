import '@fastify/multipart';
import { Body, Controller, Get, Inject, Param, ParseIntPipe, Patch, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AuthorAccess } from '../auth/auth.guard.js';
import { currentUser } from '../auth/auth.service.js';
import { HttpError } from '../common/validation.js';
import { MediaService } from './media.service.js';

@AuthorAccess()
@Controller('api/manage/media')
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}
  @Get() list() {
    return this.media.list();
  }
  @Post() async upload(@Req() request: FastifyRequest) {
    const file = await request.file();
    if (!file) throw new HttpError(400, 'Оберіть файл');
    let data: Buffer;
    try {
      data = await file.toBuffer();
    } catch {
      throw new HttpError(413, 'Файл більший за 10 МБ');
    }
    return this.media.upload(data, file.filename, currentUser(request));
  }
  @Patch(':id') describe(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.media.describe(id, body, currentUser(request));
  }
}

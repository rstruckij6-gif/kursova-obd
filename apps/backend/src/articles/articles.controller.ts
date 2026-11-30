import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Authenticated, Public } from '../auth/auth.guard.js';
import { currentUser } from '../auth/auth.service.js';
import { CommentsService } from '../comments/comments.service.js';
import { cookie } from '../common/cookies.js';
import { ReaderService } from '../reader/reader.service.js';
import { ArticlesService } from './articles.service.js';

@Public()
@Controller('api')
export class ArticlesController {
  constructor(
    @Inject(ArticlesService) private readonly articles: ArticlesService,
    @Inject(CommentsService) private readonly comments: CommentsService,
    @Inject(ReaderService) private readonly reader: ReaderService,
  ) {}
  @Get('session') session() {
    return { ready: true };
  }
  @Get('home') home() {
    return this.articles.home();
  }
  @Get('articles') list(@Query() query: unknown) {
    return this.articles.list(query);
  }
  @Get('articles/:slug') details(@Param('slug') slug: string) {
    return this.articles.details(slug);
  }
  @Post('articles/:slug/view') @HttpCode(200) async view(@Param('slug') slug: string, @Req() request: FastifyRequest) {
    if (request.authUser) await this.reader.read(request.authUser, slug);
    return this.articles.view(slug, cookie(request, 'kontur_visitor'));
  }
  @Get('articles/:slug/comments') thread(@Param('slug') slug: string, @Req() request: FastifyRequest) {
    return this.comments.thread(slug, request.authUser?.id ?? 0);
  }
  @Authenticated() @Post('articles/:slug/comments') create(@Param('slug') slug: string, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.comments.create(slug, body, currentUser(request));
  }
}

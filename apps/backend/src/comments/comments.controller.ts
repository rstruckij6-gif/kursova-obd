import { Body, Controller, Get, Inject, Patch, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { currentUser } from '../auth/auth.service.js';
import { CommentsService } from './comments.service.js';

@Controller('api/manage/comments')
export class CommentsController {
  constructor(@Inject(CommentsService) private readonly comments: CommentsService) {}
  @Get() queue(@Query() query: unknown) {
    return this.comments.queue(query);
  }
  @Patch() moderate(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.comments.moderate(body, currentUser(request));
  }
}

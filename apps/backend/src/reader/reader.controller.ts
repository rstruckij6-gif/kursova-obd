import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Authenticated, Public } from '../auth/auth.guard.js';
import { currentUser } from '../auth/auth.service.js';
import { ReaderService } from './reader.service.js';

@Authenticated()
@Controller('api')
export class ReaderController {
  constructor(@Inject(ReaderService) private readonly reader: ReaderService) {}
  @Get('me/state') state(@Req() request: FastifyRequest) {
    return this.reader.state(currentUser(request));
  }
  @Get('me/library') library(@Req() request: FastifyRequest) {
    return this.reader.library(currentUser(request));
  }
  @Post('me/bookmarks') @HttpCode(200) bookmark(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.reader.bookmark(currentUser(request), body);
  }
  @Post('me/follows') @HttpCode(200) follow(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.reader.follow(currentUser(request), body);
  }
  @Delete('me/history') clear(@Req() request: FastifyRequest) {
    return this.reader.clearHistory(currentUser(request));
  }
  @Post('comments/:id/like') @HttpCode(200) like(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.reader.like(currentUser(request), id, body);
  }
  @Post('comments/:id/report') @HttpCode(200) report(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.reader.report(currentUser(request), id, body);
  }
  @Public() @Post('newsletter') @HttpCode(200) subscribe(@Body() body: unknown) {
    return this.reader.subscribe(body);
  }
  @Public() @Post('newsletter/token') @HttpCode(200) newsletter(@Body() body: unknown) {
    return this.reader.newsletter(body);
  }
}

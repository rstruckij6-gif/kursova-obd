import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Confirmed } from '../auth/auth.guard.js';
import { UsersService } from './users.service.js';

@Controller('api/manage')
export class UsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}
  @Get('users') list(@Query() query: unknown) {
    return this.users.list(query);
  }
  @Get('users/:id') details(@Param('id', ParseIntPipe) id: number) {
    return this.users.details(id);
  }
  @Confirmed() @Patch('users/:id') update(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() request: FastifyRequest) {
    return this.users.update(id, body, request);
  }
  @Confirmed() @Delete('users/:id/sessions') closeSessions(@Param('id', ParseIntPipe) id: number, @Req() request: FastifyRequest) {
    return this.users.closeSessions(id, request);
  }
  @Confirmed() @Delete('users/:id/mfa') resetMfa(@Param('id', ParseIntPipe) id: number, @Req() request: FastifyRequest) {
    return this.users.resetMfa(id, request);
  }
  @Get('invitations') invitations() {
    return this.users.invitations();
  }
  @Confirmed() @Post('invitations') @HttpCode(200) invite(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.users.invite(body, request);
  }
  @Delete('invitations/:id') revoke(@Param('id', ParseIntPipe) id: number, @Req() request: FastifyRequest) {
    return this.users.revoke(id, request);
  }
  @Get('audit') audit(@Query() query: unknown) {
    return this.users.audit(query);
  }
}

import '@fastify/multipart';
import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Authenticated, Confirmed } from '../auth/auth.guard.js';
import { AuthService, currentUser } from '../auth/auth.service.js';
import { HttpError } from '../common/validation.js';
import { AccountService } from './account.service.js';

@Authenticated()
@Controller('api/account')
export class AccountController {
  constructor(
    @Inject(AccountService) private readonly account: AccountService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  @Get() overview(@Req() request: FastifyRequest) {
    return this.account.overview(currentUser(request));
  }
  @Post('confirm') @HttpCode(200) confirm(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.auth.confirm(body, currentUser(request), request);
  }
  @Post('avatar') @HttpCode(200) async avatar(@Req() request: FastifyRequest) {
    const file = await request.file();
    if (!file) throw new HttpError(400, 'Оберіть файл');
    let data: Buffer;
    try {
      data = await file.toBuffer();
    } catch {
      throw new HttpError(413, 'Файл більший за 10 МБ');
    }
    return this.account.avatar(data, currentUser(request));
  }
  @Delete('avatar') removeAvatar(@Req() request: FastifyRequest) {
    return this.account.removeAvatar(currentUser(request));
  }
  @Post('email/verification') @HttpCode(200) verification(@Req() request: FastifyRequest) {
    return this.account.resend(currentUser(request));
  }
  @Confirmed() @Post('email') @HttpCode(200) email(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.account.changeEmail(body, currentUser(request), request);
  }
  @Confirmed() @Post('mfa/setup') @HttpCode(200) setup(@Req() request: FastifyRequest) {
    return this.account.setupMfa(currentUser(request));
  }
  @Confirmed() @Post('mfa/enable') @HttpCode(200) enable(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.account.enableMfa(body, currentUser(request), request);
  }
  @Confirmed() @Post('mfa/codes') @HttpCode(200) codes(@Req() request: FastifyRequest) {
    return this.account.renewCodes(currentUser(request), request);
  }
  @Confirmed() @Delete('mfa') disable(@Req() request: FastifyRequest) {
    return this.account.disableMfa(currentUser(request), request);
  }
  @Get('events') events(@Query() query: unknown, @Req() request: FastifyRequest) {
    return this.account.events(query, currentUser(request).id);
  }
  @Patch('notifications') notifications(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.account.notifications(body, currentUser(request));
  }
  @Confirmed() @Get('export') export(@Req() request: FastifyRequest) {
    return this.account.export(currentUser(request), request);
  }
  @Confirmed() @Post('deletion') @HttpCode(200) remove(@Req() request: FastifyRequest) {
    return this.account.scheduleDeletion(currentUser(request), request);
  }
  @Delete('deletion') restore(@Req() request: FastifyRequest) {
    return this.account.cancelDeletion(currentUser(request), request);
  }
}

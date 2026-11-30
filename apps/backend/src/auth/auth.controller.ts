import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Authenticated, Public } from './auth.guard.js';
import { AuthService, currentUser } from './auth.service.js';

@Public()
@Controller('api/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @Get('session') session(@Req() request: FastifyRequest) {
    return { user: request.authUser ?? null };
  }
  @Post('login') @HttpCode(200) login(@Body() body: unknown, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.auth.login(body, request, reply);
  }
  @Post('login/mfa') @HttpCode(200) loginMfa(@Body() body: unknown, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.auth.loginMfa(body, request, reply);
  }
  @Post('verify') @HttpCode(200) verify(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.auth.verifyEmail(body, request);
  }
  @Post('invitation') @HttpCode(200) invitation(@Body() body: unknown) {
    return this.auth.invitation(body);
  }
  @Post('invitation/accept') @HttpCode(200) acceptInvitation(@Body() body: unknown, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.auth.acceptInvitation(body, request, reply);
  }
  @Post('register') @HttpCode(200) register(@Body() body: unknown, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.auth.register(body, request, reply);
  }
  @Post('logout') @HttpCode(200) logout(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.auth.logout(request, reply);
  }
  @Post('forgot') @HttpCode(200) forgot(@Body() body: unknown) {
    return this.auth.forgot(body);
  }
  @Post('reset') @HttpCode(200) reset(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.auth.reset(body, request);
  }
  @Authenticated() @Post('password') @HttpCode(200) password(@Body() body: unknown, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.auth.changePassword(body, currentUser(request), request, reply);
  }
  @Authenticated() @Patch('profile') profile(@Body() body: unknown, @Req() request: FastifyRequest) {
    return this.auth.profile(body, currentUser(request));
  }
  @Authenticated() @Get('sessions') sessions(@Req() request: FastifyRequest) {
    return this.auth.sessions(currentUser(request), request);
  }
  @Authenticated() @Delete('sessions/:id') closeSession(@Param('id', ParseIntPipe) id: number, @Req() request: FastifyRequest) {
    return this.auth.closeSession(id, currentUser(request), request);
  }
  @Authenticated() @Delete('sessions') closeSessions(@Req() request: FastifyRequest) {
    return this.auth.closeOthers(currentUser(request), request);
  }
}

import { type CanActivate, type ExecutionContext, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { AuthService } from './auth.service.js';
import { HttpError } from '../common/validation.js';

type Access = 'public' | 'authenticated' | 'author' | 'admin';
const access = (level: Access) => SetMetadata('access', level);
export const Public = () => access('public');
export const Authenticated = () => access('authenticated');
export const Confirmed = () => SetMetadata('confirmed', true);
export const AuthorAccess = () => access('author');

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const user = await this.auth.resolve(request);
    request.authUser = user;
    const level = this.reflector.getAllAndOverride<Access>('access', [context.getHandler(), context.getClass()]) ?? 'admin';
    if (level === 'public') return true;
    if (!user) throw new HttpError(401, 'Увійдіть до облікового запису');
    if (level === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Дія доступна лише редакторам');
    if (level === 'author' && user.role === 'reader') throw new HttpError(403, 'Дія доступна лише авторам');
    if (this.reflector.getAllAndOverride<boolean>('confirmed', [context.getHandler(), context.getClass()]) && !this.auth.confirmed(request))
      throw new HttpError(428, 'Підтвердьте пароль, щоб продовжити');
    return true;
  }
}

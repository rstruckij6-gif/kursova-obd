import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { SecurityService } from './security.service.js';
import { AuthService } from './auth.service.js';
@Global()
@Module({controllers:[AuthController],providers:[SecurityService,AuthService,{provide:APP_GUARD,useClass:AuthGuard}],exports:[SecurityService,AuthService]})
export class AuthModule {}

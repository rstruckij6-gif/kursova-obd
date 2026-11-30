import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AccountController } from './account/account.controller.js';
import { AccountService } from './account/account.service.js';
import { AnalyticsController } from './analytics/analytics.controller.js';
import { AnalyticsService } from './analytics/analytics.service.js';
import { ArticlesController } from './articles/articles.controller.js';
import { ArticlesService } from './articles/articles.service.js';
import { AuthModule } from './auth/auth.module.js';
import { CommentsController } from './comments/comments.controller.js';
import { CommentsService } from './comments/comments.service.js';
import { EditorialController } from './editorial/editorial.controller.js';
import { EditorialService } from './editorial/editorial.service.js';
import { PublisherService } from './editorial/publisher.service.js';
import { LabsController } from './labs/labs.controller.js';
import { LabsService } from './labs/labs.service.js';
import { HealthController } from './platform/health.controller.js';
import { MailService } from './platform/mail.service.js';
import { MediaController } from './platform/media.controller.js';
import { MediaService } from './platform/media.service.js';
import { PLATFORM, type PlatformOptions } from './platform/options.js';
import { PagesService } from './platform/pages.service.js';
import { ResponseCache } from './platform/response-cache.js';
import { PrismaService } from './prisma/prisma.service.js';
import { ReaderController } from './reader/reader.controller.js';
import { ReaderService } from './reader/reader.service.js';
import { TaxonomyController } from './taxonomy/taxonomy.controller.js';
import { TaxonomyService } from './taxonomy/taxonomy.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

@Global()
@Module({})
class DatabaseModule {
  static register(options: PlatformOptions): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: PLATFORM, useValue: options }, { provide: PrismaService, useFactory: () => new PrismaService(options.connectionString) }, ResponseCache, MailService],
      exports: [PLATFORM, PrismaService, ResponseCache, MailService],
    };
  }
}

@Module({})
export class AppModule {
  static register(options: PlatformOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.register(options), AuthModule],
      controllers: [AccountController, ArticlesController, CommentsController, EditorialController, TaxonomyController, AnalyticsController, LabsController, ReaderController, UsersController, MediaController, HealthController],
      providers: [AccountService, ArticlesService, CommentsService, EditorialService, PublisherService, TaxonomyService, AnalyticsService, LabsService, ReaderService, UsersService, MediaService, PagesService],
    };
  }
}

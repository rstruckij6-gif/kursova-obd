import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ResponseCache } from '../platform/response-cache.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class PublisherService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(ResponseCache) private readonly cache: ResponseCache,
  ) {}
  async onModuleInit() {
    await this.publish();
    this.timer = setInterval(() => void this.publish(), 10000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async publish() {
    try {
      const [result] = await this.db.$queryRaw<{ total: number }[]>`SELECT publish_due_articles() AS total`;
      if (result?.total) this.cache.clear();
    } catch (error) {
      console.error('Scheduled publishing failed', { name: error instanceof Error ? error.name : 'unknown' });
    }
  }
}

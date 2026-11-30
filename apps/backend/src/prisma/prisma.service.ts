import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  readonly sql: pg.Pool;
  constructor(connectionString: string) {
    const pool = new pg.Pool({ connectionString, max: 20, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000, options: '-c timezone=UTC' });
    pool.on('error', (error) => console.error('PostgreSQL connection error', { name: error.name }));
    super({ adapter: new PrismaPg(pool) });
    this.sql = pool;
  }
  async onModuleDestroy() {
    await this.$disconnect();
    await this.sql.end();
  }
  async page<T>(sql: Prisma.Sql, requested: number, size: number) {
    const [count] = await this.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT COUNT(*)::INT AS total FROM (${sql}) counted`);
    const total = count?.total ?? 0;
    const pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(requested, pages);
    const items = await this.$queryRaw<T[]>(Prisma.sql`${sql} LIMIT ${size} OFFSET ${(page - 1) * size}`);
    return { items, total, page, pages, size };
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { HttpError, object } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface LabQuery {
  stage: number;
  id: number;
  title: string;
  sql: string;
}
function isLabQuery(value: unknown): value is LabQuery {
  if (!value || typeof value !== 'object') return false;
  return 'stage' in value && typeof value.stage === 'number' && 'id' in value && typeof value.id === 'number' && 'title' in value && typeof value.title === 'string' && 'sql' in value && typeof value.sql === 'string';
}

@Injectable()
export class LabsService {
  private queries?: Promise<LabQuery[]>;
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  list() {
    this.queries ??= readFile(path.resolve(import.meta.dirname, '../../../../db/lab-queries.json'), 'utf8').then((content) => {
      const value: unknown = JSON.parse(content);
      if (!Array.isArray(value) || !value.every(isLabQuery)) throw new Error('Invalid lab whitelist');
      return value;
    });
    return this.queries;
  }
  async schema() {
    const result = await this.db.sql.query<{ table_name: string; column_name: string; data_type: string; is_nullable: string }>(
      "SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> '_prisma_migrations' ORDER BY table_name, ordinal_position",
    );
    return result.rows;
  }
  async run(input: unknown) {
    const params = object(input);
    const query = (await this.list()).find((item) => item.stage === Number(params.stage) && item.id === Number(params.query));
    if (!query) throw new HttpError(404, 'Навчальний запит не знайдено');
    const client = await this.db.sql.connect();
    try {
      await client.query('BEGIN READ ONLY');
      await client.query("SET LOCAL statement_timeout = '5s'");
      const result = await client.query<Record<string, unknown>>(`SELECT * FROM (${query.sql}) AS lab_result LIMIT 200`);
      await client.query('COMMIT');
      return { ...query, fields: result.fields.map((field) => field.name), rows: result.rows };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

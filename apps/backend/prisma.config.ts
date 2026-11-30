import { defineConfig } from 'prisma/config';
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? process.env.OBD_DATABASE_URL ?? 'postgresql://localhost:55434/kontur_media' },
});

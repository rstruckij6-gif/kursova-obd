import { startDatabase } from './database.ts';
import { prisma } from './runtime.ts';

const database = await startDatabase();
try {
  await prisma(['studio', '--port', '5556', '--browser', 'none'], database.url);
} finally {
  database.stop();
}

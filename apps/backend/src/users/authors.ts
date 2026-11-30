import type { Prisma } from '../generated/prisma/client.js';

export async function ensureAuthor(tx: Prisma.TransactionClient, userId: number, name: string) {
  if (await tx.author.findUnique({ where: { user_id: userId } })) return;
  await tx.author.create({ data: { user_id: userId, full_name: name, slug: `author-${userId}`, position: 'Автор' } });
}

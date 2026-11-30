import { Prisma } from '../generated/prisma/client.js';

export function serialize(value: unknown): unknown {
  if (value instanceof Prisma.Decimal || typeof value === 'bigint') return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]));
  return value;
}

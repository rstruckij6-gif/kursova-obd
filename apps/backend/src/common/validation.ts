export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, "Очікується об'єкт полів");
  return Object.fromEntries(Object.entries(value));
}
export function text(value: unknown, name: string, max: number, min = 1): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max)
    throw new HttpError(400, 'Перевірте заповнення полів', { [name]: `Від ${min} до ${max} символів` });
  return value.trim();
}
export function integer(value: unknown, name: string, min = 1, max = 2147483647): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw new HttpError(400, 'Перевірте числове поле', { [name]: `Ціле число від ${min} до ${max}` });
  return value;
}
export function queryInteger(value: unknown, name: string, fallback: number): number {
  return value === undefined || value === '' ? fallback : integer(Number(value), name);
}
export function flag(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') throw new HttpError(400, 'Перевірте стан поля', { [name]: 'Оберіть значення' });
  return value;
}
export function slug(value: unknown, name = 'slug'): string {
  const result = text(value, name, 120);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(result)) throw new HttpError(400, 'Перевірте адресу', { [name]: 'Латинські літери, цифри й дефіс' });
  return result;
}
export function date(value: unknown, name: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, 'Перевірте період', { [name]: 'Вкажіть дату' });
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value)
    throw new HttpError(400, 'Перевірте період', { [name]: 'Вкажіть правильну дату' });
  return value;
}
export function optional(value: unknown, name: string, max = 120): string {
  return value === undefined || value === '' ? '' : text(value, name, max, 0);
}
export const statuses = ['draft', 'review', 'scheduled', 'published', 'archived'] as const;
export type ArticleStatus = (typeof statuses)[number];
export function articleStatus(value: unknown): ArticleStatus {
  const status = statuses.find((item) => item === value);
  if (!status) throw new HttpError(400, 'Невідомий статус', { status: 'Оберіть статус' });
  return status;
}
export const commentStatuses = ['pending', 'approved', 'rejected', 'spam'] as const;
export type CommentStatus = (typeof commentStatuses)[number];
export function commentStatus(value: unknown): CommentStatus {
  const status = commentStatuses.find((item) => item === value);
  if (!status) throw new HttpError(400, 'Невідомий статус', { status: 'Оберіть статус' });
  return status;
}

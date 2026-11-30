const zone = "Europe/Kyiv";
export const number = (value: number) => new Intl.NumberFormat("uk-UA").format(value);
export const shortDate = (value: string) => new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", timeZone: zone }).format(new Date(value));
export const longDate = (value: string) => new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", year: "numeric", timeZone: zone }).format(new Date(value));
export const dateTime = (value: string) => new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: zone }).format(new Date(value));
export function plural(count: number, one: string, few: string, many: string) {
  const rule = new Intl.PluralRules("uk").select(count);
  return `${number(count)} ${rule === "one" ? one : rule === "few" ? few : many}`;
}
export const localDay = (value: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(value);
const letters: Record<string, string> = { а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ю: "iu", я: "ia", ь: "", "'": "", "’": "" };
export const slugify = (value: string) =>
  [...value.toLowerCase()].map((letter) => letters[letter] ?? letter).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 110).replace(/-+$/, "");
export const statusLabels: Record<string, string> = { draft: "Чернетка", review: "На перевірці", scheduled: "Заплановано", published: "Опубліковано", archived: "В архіві" };
export function downloadCsv(rows: (string | number)[][], filename: string) {
  const safe = (value: string | number) => {
    const content = String(value);
    return `"${(/^[=+\-@]/.test(content) ? `'${content}` : content).replaceAll('"', '""')}"`;
  };
  const url = URL.createObjectURL(new Blob(["﻿" + rows.map((row) => row.map(safe).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

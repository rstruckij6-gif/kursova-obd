import { ApiError } from "./resource";

interface DemoCard { id: number; title: string; lead: string; category: string; category_slug: string; author: string; author_slug: string }
interface DemoList { size: number; cards: DemoCard[]; order: Record<string, number[]>; tags: Record<string, number[]> }

const base = import.meta.env.BASE_URL;
const cache = new Map<string, Promise<unknown>>();
function load(file: string): Promise<unknown> {
  let value = cache.get(file);
  if (!value) {
    value = fetch(`${base}api/${file}`).then(async (response) => {
      if (!response.ok) throw new ApiError("Матеріал не знайдено", {}, 404);
      const text = await response.text();
      return JSON.parse(text.replaceAll('"/media/', `"${base}media/`)) as unknown;
    });
    value.catch(() => cache.delete(file));
    cache.set(file, value);
  }
  return value;
}

async function list(search: URLSearchParams) {
  const data = (await load("list.json")) as DemoList;
  const byId = new Map(data.cards.map((card) => [card.id, card]));
  const sort = search.get("sort") ?? "";
  let items = data.order[sort]?.flatMap((id) => byId.get(id) ?? []) ?? data.cards;
  const category = search.get("category"), author = search.get("author"), tag = search.get("tag");
  const terms = (search.get("q") ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (category) items = items.filter((card) => card.category_slug === category);
  if (author) items = items.filter((card) => card.author_slug === author);
  if (tag) items = items.filter((card) => data.tags[tag]?.includes(card.id));
  if (terms.length) items = items.filter((card) => { const text = `${card.title} ${card.lead} ${card.category} ${card.author}`.toLowerCase(); return terms.every((term) => text.includes(term)); });
  const pages = Math.max(1, Math.ceil(items.length / data.size));
  const page = Math.min(pages, Math.max(1, Number(search.get("page")) || 1));
  return { items: items.slice((page - 1) * data.size, page * data.size), total: items.length, page, pages, size: data.size };
}

interface DemoAccount { email: string; password: string; role: string }
export const demoAccounts = [
  { label: "Головний редактор", email: "admin@kontur.test", password: "kontur-admin-2026" },
  { label: "Автор", email: "author@kontur.test", password: "kontur-author-2026" },
  { label: "Читач", email: "reader@kontur.test", password: "kontur-reader-2026" },
];
const roleKey = "kontur-demo-role";
const currentRole = () => { try { return localStorage.getItem(roleKey); } catch { return null; } };
const fileOf = (route: string) => route.slice(1).replace(/[^a-zA-Z0-9-]/g, "_");

async function signIn(body: string | undefined) {
  const input = JSON.parse(body ?? "{}") as { email?: string; password?: string };
  const accounts = Object.values((await load("accounts.json")) as Record<string, DemoAccount>);
  const account = accounts.find((item) => item.email === input.email?.trim().toLowerCase() && item.password === input.password);
  if (!account) throw new ApiError("Невірна пошта або пароль. Скористайтеся демоакаунтом нижче", {}, 400);
  try { localStorage.setItem(roleKey, account.role); } catch { throw new ApiError("Браузер заблокував збереження входу", {}, 0); }
  return load(`user/${account.role}/auth_session.json`);
}

export async function demoRequest(path: string, method?: string, body?: string): Promise<unknown> {
  const [route = "", query = ""] = path.split("?");
  if (method === "POST" && route === "/auth/login") return signIn(body);
  if (method === "POST" && route === "/auth/logout") { try { localStorage.removeItem(roleKey); } catch { return {}; } return {}; }
  if (method && method !== "GET") throw new ApiError("Це демо-версія на GitHub Pages: зміни не зберігаються", {}, 0);
  const role = currentRole();
  if (role && /^\/(auth\/session|auth\/sessions|account|me|manage)(\/|$)/.test(route)) {
    if (route === "/manage/labs/run") { const search = new URLSearchParams(query); return load(`user/${role}/manage_labs_run_${search.get("stage") ?? ""}-${search.get("query") ?? ""}.json`); }
    return load(`user/${role}/${fileOf(route)}.json`);
  }
  if (route === "/auth/session") return { user: null };
  if (route === "/home") return load("home.json");
  if (route === "/taxonomy") return load("taxonomy.json");
  if (route === "/articles") return list(new URLSearchParams(query));
  const match = /^\/articles\/([^/]+)(\/comments)?$/.exec(route);
  if (match?.[1]) return load(`${match[2] ? "comments" : "articles"}/${decodeURIComponent(match[1])}.json`);
  throw new ApiError("У демо-версії цей розділ недоступний. Запустіть повну версію сайту", {}, 0);
}

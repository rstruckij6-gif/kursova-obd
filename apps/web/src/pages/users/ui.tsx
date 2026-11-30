import { useEffect, useState } from "react";
import type { Page } from "../../entities/article";
import { Avatar, roleLabels } from "../../entities/session";
import { useResource } from "../../shared/api";
import { dateTime, plural, shortDate } from "../../shared/lib";
import { Empty, Load, Pager, Table } from "../../shared/ui";
import { UserDetails } from "./details";
import { Invitations } from "./invitations";

interface Account { id: number; email: string; display_name: string; role: string; is_blocked: boolean; created_at: string; comments: number; avatar_key: string | null; deletion_at: string | null; deleted_at: string | null; mfa_enabled: boolean; email_verified: boolean; last_seen_at: string | null }
interface Entry { id: number; action: string; details: string; ip: string; created_at: string; display_name: string | null }
const verbs: Record<string, string> = { POST: "Створено або змінено", PATCH: "Оновлено", DELETE: "Видалено" };
const areas: Record<string, string> = { users: "Користувачі", invitations: "Запрошення", articles: "Статті", comments: "Коментарі", taxonomy: "Довідники", media: "Зображення" };
const states: Record<string, string> = { active: "Активні", blocked: "Заблоковані", unverified: "Без підтвердженої пошти", deletion: "На видаленні та видалені" };
const state = (item: Account) => item.deleted_at ? "Видалено" : item.deletion_at ? "Очікує видалення" : item.is_blocked ? "Заблоковано" : item.email_verified ? "Активний" : "Пошту не підтверджено";

function useSearch(onChange: () => void) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (query.trim() === search) return;
    const timer = window.setTimeout(() => { setSearch(query.trim()); onChange(); }, 300);
    return () => window.clearTimeout(timer);
  }, [query, search, onChange]);
  return { query, setQuery, search };
}
function Filter({ label, all, items, value, onChange }: { label: string; all: string; items: Record<string, string>; value: string; onChange: (value: string) => void }) {
  return <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}><option value="">{all}</option>{Object.entries(items).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>;
}
const first = (setPage: (page: number) => void) => () => setPage(1);

export function UsersPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ role: "", state: "" });
  const [selected, setSelected] = useState<number | null>(null);
  const [reset] = useState(() => first(setPage));
  const { query, setQuery, search } = useSearch(reset);
  const resource = useResource<Page<Account>>(`/manage/users?${new URLSearchParams({ page: String(page), q: search, ...filters })}`);
  const filter = (change: Partial<typeof filters>) => { setFilters({ ...filters, ...change }); setPage(1); };
  return (
    <><header className="work-head"><h1>Користувачі</h1></header>
    <Invitations />
    <div className="filters"><input type="search" aria-label="Пошук користувачів" placeholder="Ім'я або пошта" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} /><Filter label="Роль" all="Усі ролі" items={roleLabels} value={filters.role} onChange={(role) => filter({ role })} /><Filter label="Стан" all="Будь-який стан" items={states} value={filters.state} onChange={(value) => filter({ state: value })} /></div>
    <Load resource={resource} skeleton="rows">{(data) => data.items.length ? <><p className="count" role="status">{plural(data.total, "користувач", "користувачі", "користувачів")}</p><Table label="Користувачі" columns={[{ label: "Користувач" }, { label: "Роль" }, { label: "Стан" }, { label: "2FA" }, { label: "Активність" }, { label: "Коментарі", numeric: true }, { label: "Від" }, { label: "Дії", hidden: true }]} rows={data.items.map((item) => ({ key: item.id, cells: [<div className="user-cell"><Avatar name={item.display_name} avatarKey={item.avatar_key} /><span><b>{item.display_name}</b><small>{item.email}</small></span></div>, roleLabels[item.role], state(item), item.mfa_enabled ? "Так" : "Ні", item.last_seen_at ? dateTime(item.last_seen_at) : "Немає сеансів", item.comments, shortDate(item.created_at), <button className="text-button" aria-label={`Відкрити: ${item.display_name}`} onClick={() => setSelected(item.id)}>Відкрити</button>] }))} /><Pager page={data.page} pages={data.pages} onChange={setPage} /></> : <Empty title="Користувачів не знайдено"><button className="button" onClick={() => { setQuery(""); filter({ role: "", state: "" }); }}>Скинути фільтри</button></Empty>}</Load>
    {selected !== null && <UserDetails id={selected} onClose={() => setSelected(null)} />}</>
  );
}
export function AuditPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ area: "", method: "" });
  const [reset] = useState(() => first(setPage));
  const { query, setQuery, search } = useSearch(reset);
  const resource = useResource<Page<Entry>>(`/manage/audit?${new URLSearchParams({ page: String(page), q: search, ...filters })}`);
  const filter = (change: Partial<typeof filters>) => { setFilters({ ...filters, ...change }); setPage(1); };
  return (
    <><header className="work-head"><h1>Журнал дій</h1></header>
    <div className="filters"><input type="search" aria-label="Пошук у журналі" placeholder="Хто або що змінилося" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} /><Filter label="Розділ" all="Усі розділи" items={areas} value={filters.area} onChange={(area) => filter({ area })} /><Filter label="Дія" all="Усі дії" items={verbs} value={filters.method} onChange={(method) => filter({ method })} /></div>
    <Load resource={resource} skeleton="rows">{(data) => data.items.length ? <><p className="count" role="status">{plural(data.total, "запис", "записи", "записів")}</p><Table label="Журнал дій" rowHeader={false} columns={[{ label: "Дія" }, { label: "Об'єкт" }, { label: "Зміни" }, { label: "Хто" }, { label: "Коли" }]} rows={data.items.map((item) => {
      const [method = "", target = ""] = item.action.split(" ");
      const [, area = "", ...rest] = target.split("/");
      return { key: item.id, cells: [verbs[method] ?? method, <>{areas[area] ?? area}{rest.length > 0 && <small>{rest.join(" / ")}</small>}</>, item.details, <>{item.display_name ?? "Система"}{item.ip && <small>{item.ip}</small>}</>, dateTime(item.created_at)] };
    })} /><Pager page={data.page} pages={data.pages} onChange={setPage} /></> : <Empty title="Дій не знайдено"><button className="button" onClick={() => { setQuery(""); filter({ area: "", method: "" }); }}>Скинути фільтри</button></Empty>}</Load></>
  );
}

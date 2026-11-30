import { useEffect, useState } from "react";
import type { Page } from "../../entities/article";
import { api, useResource } from "../../shared/api";
import { dateTime } from "../../shared/lib";
import { Empty, Load, PageLink, Pager, useNotify, useSubmit } from "../../shared/ui";

interface Item { id: number; body: string; status: string; created_at: string; parent_id: number | null; display_name: string; email: string; title: string; slug: string; moderator: string | null; reports: string | null }
interface Queue extends Page<Item> { counts: Record<string, number> }
const tabs = [["pending", "Очікують"], ["approved", "Схвалені"], ["rejected", "Відхилені"], ["spam", "Спам"], ["reported", "Скарги"]] as const;
const decisions = [["approved", "Схвалити"], ["rejected", "Відхилити"], ["spam", "Спам"]] as const;
export function ModerationPage() {
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const resource = useResource<Queue>(`/manage/comments?status=${status}&page=${page}&q=${encodeURIComponent(search)}`);
  const form = useSubmit();
  const notify = useNotify();
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(query.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  useEffect(() => setSelected([]), [status, page, search]);
  const decide = (ids: number[], next: string) => void form.run(async () => {
    const result = await api.write<{ updated: number }>("/manage/comments", "PATCH", { ids, status: next });
    setSelected([]);
    document.getElementById("main")?.focus({ preventScroll: true });
    notify(`Оновлено коментарів: ${result.updated}`);
  });
  const buttons = (ids: number[], name?: string) => decisions.filter(([value]) => value !== status).map(([value, label]) => <button key={value} className={value === "approved" ? "button primary" : "button"} disabled={form.busy} aria-label={name ? `${label}: ${name}` : undefined} onClick={() => decide(ids, value)}>{label}</button>);
  return (
    <><header className="work-head"><h1>Модерація</h1></header>
    <div className="filters"><input type="search" aria-label="Пошук коментарів" placeholder="Текст, читач або стаття" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    <div className="tabs" role="group" aria-label="Статус коментарів">{tabs.map(([value, label]) => <button key={value} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); }}>{label} <b>{resource.data?.counts[value] ?? 0}</b></button>)}</div>
    {form.error && <p className="inline-error" role="alert">{form.error}</p>}
    <Load resource={resource} skeleton="rows">{(data) => data.items.length ? <>
      <div className="bulk"><label className="check"><input type="checkbox" ref={(element) => { if (element) element.indeterminate = selected.length > 0 && selected.length < data.items.length; }} checked={selected.length === data.items.length} onChange={(event) => setSelected(event.target.checked ? data.items.map((item) => item.id) : [])} /> Обрати всі на сторінці</label>{selected.length > 0 && <div className="actions"><span role="status">Обрано: {selected.length}</span>{buttons(selected)}</div>}</div>
      <ul className="queue">{data.items.map((item) => <li key={item.id}><input type="checkbox" aria-label={`Обрати коментар: ${item.display_name}`} checked={selected.includes(item.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} /><div><header><b>{item.display_name}</b><span>{item.email}</span><time dateTime={item.created_at}>{dateTime(item.created_at)}</time></header><p>{item.body}</p>{item.reports && <p className="inline-error">Скарги: {item.reports}</p>}<footer><PageLink view="article" params={{ slug: item.slug }}>{item.title}</PageLink>{item.moderator && <span>Рішення: {item.moderator}</span>}</footer></div><div className="actions">{buttons([item.id], item.display_name)}</div></li>)}</ul>
      <Pager page={data.page} pages={data.pages} onChange={setPage} /></> : <Empty title={status === "pending" ? "Черга порожня, усе розглянуто" : "Коментарів немає"} />}</Load></>
  );
}

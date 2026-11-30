import { useEffect, useState } from "react";
import type { ArticleCard, Page } from "../../entities/article";
import { useResource } from "../../shared/api";
import { dateTime, number, plural, replaceParams, statusLabels, useLocationParams } from "../../shared/lib";
import { Empty, Load, PageLink, Pager, Status, Table } from "../../shared/ui";

interface ManagedArticle extends ArticleCard { status: string; scheduled_at: string | null; updated_at: string }
export function ArticlesPage() {
  const params = useLocationParams();
  const filters = { status: params.get("status") ?? "", q: params.get("q") ?? "", sort: params.get("sort") ?? "", page: params.get("page") ?? "" };
  const [query, setQuery] = useState(filters.q);
  const resource = useResource<Page<ManagedArticle>>(`/manage/articles?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString()}`);
  const change = (next: Partial<typeof filters>) => replaceParams("articles", { ...filters, page: "", ...next });
  useEffect(() => {
    if (query.trim() === filters.q) return;
    const timer = window.setTimeout(() => change({ q: query.trim() }), 300);
    return () => window.clearTimeout(timer);
  });
  return (
    <><header className="work-head"><h1>Статті</h1><PageLink view="editor" className="button primary">Нова стаття</PageLink></header>
    <div className="filters"><input type="search" aria-label="Пошук статей" placeholder="Назва статті" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} /><select aria-label="Сортування" value={filters.sort} onChange={(event) => change({ sort: event.target.value })}><option value="">Останні зміни</option><option value="views">Перегляди</option><option value="title">Назва</option></select></div>
    <div className="tabs" role="group" aria-label="Статус"><button aria-pressed={!filters.status} onClick={() => change({ status: "" })}>Усі</button>{Object.entries(statusLabels).map(([status, label]) => <button key={status} aria-pressed={filters.status === status} onClick={() => change({ status })}>{label}</button>)}</div>
    <Load resource={resource} skeleton="rows">{(data) => data.items.length ? <><p className="count" role="status">{plural(data.total, "стаття", "статті", "статей")}</p><Table label="Статті" columns={[{ label: "Назва" }, { label: "Статус" }, { label: "Автор" }, { label: "Рубрика" }, { label: "Перегляди", numeric: true }, { label: "Змінено" }]} rows={data.items.map((item) => ({ key: item.id, cells: [<PageLink view="editor" params={{ id: item.id }}>{item.title}</PageLink>, <><Status value={item.status} />{item.scheduled_at && <small>{dateTime(item.scheduled_at)}</small>}</>, item.author, item.category, number(item.views_count), dateTime(item.updated_at)] }))} /><Pager page={data.page} pages={data.pages} onChange={(page) => change({ page: String(page) })} /></> : <Empty title="Статей за цими умовами немає">{(filters.q || filters.status) && <button className="button" onClick={() => { setQuery(""); replaceParams("articles", {}); }}>Скинути фільтри</button>}</Empty>}</Load></>
  );
}

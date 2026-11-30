import { useState } from "react";
import { useResource } from "../../shared/api";
import { downloadCsv, localDay, number } from "../../shared/lib";
import { AreaChart, Bars, Field, Load, PageLink, Table } from "../../shared/ui";

interface Report {
  totals: { views: number; previous_views: number; published: number; comments: number };
  daily: { day: string; views: number }[];
  articles: { id: number; slug: string; title: string; category: string; author: string; views: number; comments: number }[];
  categories: { name: string; hue: number; views: number }[];
  authors: { name: string; views: number; articles: number }[];
  tags: { name: string; views: number }[];
}
const ago = (days: number) => localDay(new Date(Date.now() - days * 86400000));
export function AnalyticsPage() {
  const [period, setPeriod] = useState({ from: ago(29), to: ago(0) });
  const valid = Boolean(period.from && period.to && period.from <= period.to);
  const resource = useResource<Report>(valid ? `/manage/analytics?from=${period.from}&to=${period.to}` : null);
  return (
    <><header className="work-head"><h1>Аналітика</h1><div className="actions">{[7, 30, 90].map((days) => <button key={days} className="button" aria-pressed={period.from === ago(days - 1) && period.to === ago(0)} onClick={() => setPeriod({ from: ago(days - 1), to: ago(0) })}>{days} днів</button>)}</div></header>
    <div className="filters dates"><Field label="Від"><input type="date" value={period.from} max={period.to} onChange={(event) => setPeriod({ ...period, from: event.target.value })} /></Field><Field label="До" error={valid ? undefined : "Дата завершення має бути не раніше початку"}><input type="date" value={period.to} min={period.from} onChange={(event) => setPeriod({ ...period, to: event.target.value })} /></Field></div>
    {valid && <Load resource={resource} skeleton="panels">{(data) => {
      const change = data.totals.previous_views ? Math.round((data.totals.views / data.totals.previous_views - 1) * 100) : null;
      return <>
        <section className="figures"><div><b>{number(data.totals.views)}</b><span>переглядів{change !== null && `, ${change > 0 ? "+" : ""}${change} % до попереднього періоду`}</span></div><div><b>{number(data.totals.published)}</b><span>опублікованих матеріалів</span></div><div><b>{number(data.totals.comments)}</b><span>схвалених коментарів</span></div></section>
        <section className="panel"><header><h2>Перегляди за днями</h2></header><AreaChart data={data.daily} /></section>
        <section className="panel"><header><h2>Найпопулярніші матеріали</h2><button className="button" onClick={() => downloadCsv([["Стаття", "Рубрика", "Автор", "Перегляди", "Коментарі"], ...data.articles.map((item) => [item.title, item.category, item.author, item.views, item.comments])], `kontur-${period.from}-${period.to}.csv`)}>Завантажити CSV</button></header><Table label="Найпопулярніші матеріали" columns={[{ label: "Стаття" }, { label: "Рубрика" }, { label: "Автор" }, { label: "Перегляди", numeric: true }, { label: "Коментарі", numeric: true }]} rows={data.articles.map((item) => ({ key: item.id, cells: [<PageLink view="editor" params={{ id: item.id }}>{item.title}</PageLink>, item.category, item.author, number(item.views), item.comments] }))} /></section>
        <div className="split three"><section className="panel"><header><h2>Рубрики</h2></header><Bars data={data.categories} /></section><section className="panel"><header><h2>Автори</h2></header><Bars data={data.authors} /></section><section className="panel"><header><h2>Теги</h2></header><Bars data={data.tags} /></section></div>
      </>;
    }}</Load>}</>
  );
}

import type { StatusChange } from "../../entities/article";
import { useSession } from "../../entities/session";
import { useResource } from "../../shared/api";
import { dateTime, number, plural, statusLabels } from "../../shared/lib";
import { AreaChart, Load, PageLink, Status } from "../../shared/ui";

interface Overview {
  statuses: { status: string; total: number }[];
  daily: { day: string; views: number }[];
  recent: (StatusChange & { article_id: number; title: string })[];
  upcoming: { id: number; title: string; scheduled_at: string; author: string }[];
  pending: number;
}
export function OverviewPage() {
  const { user } = useSession();
  const resource = useResource<Overview>("/manage/overview");
  return (
    <><header className="work-head"><h1>Огляд</h1><PageLink view="editor" className="button primary">Нова стаття</PageLink></header>
    <Load resource={resource} skeleton="panels">{(data) => <>
      <section className="pipeline" aria-label="Матеріали за статусами">{Object.entries(statusLabels).map(([status, label]) => <PageLink key={status} view="articles" params={{ status }}><b>{data.statuses.find((item) => item.status === status)?.total ?? 0}</b><span>{status === "draft" ? "Чернетки" : label}</span></PageLink>)}</section>
      {user?.role === "admin" && data.pending > 0 && <PageLink view="moderation" className="callout">{plural(data.pending, "коментар очікує", "коментарі очікують", "коментарів очікують")} модерації</PageLink>}
      <section className="panel"><header><h2>Перегляди за 30 днів</h2><b>{number(data.daily.reduce((sum, item) => sum + item.views, 0))}</b></header><AreaChart data={data.daily} /></section>
      <div className="split">
        <section className="panel"><header><h2>Найближчі публікації</h2></header>{data.upcoming.length ? <ul className="lines">{data.upcoming.map((item) => <li key={item.id}><PageLink view="editor" params={{ id: item.id }}>{item.title}</PageLink><span>{dateTime(item.scheduled_at)}</span></li>)}</ul> : <p className="notice">Запланованих матеріалів немає.</p>}</section>
        <section className="panel"><header><h2>Останні зміни</h2></header><ul className="lines">{data.recent.map((item) => <li key={item.id}><PageLink view="editor" params={{ id: item.article_id }}>{item.title}</PageLink><span><Status value={item.new_status} /> {dateTime(item.changed_at)}</span></li>)}</ul></section>
      </div>
    </>}</Load></>
  );
}

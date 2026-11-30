import { useState } from "react";
import type { Page } from "../../entities/article";
import { device, EventList } from "../../entities/session";
import type { SecurityEvent } from "../../entities/session";
import { api, useResource } from "../../shared/api";
import { dateTime } from "../../shared/lib";
import { Empty, Load, Pager, useNotify, useSubmit } from "../../shared/ui";
import { Section } from "./model";

interface SessionItem { id: number; ip: string; user_agent: string; created_at: string; last_seen_at: string; current: boolean }

export function Devices() {
  const resource = useResource<SessionItem[]>("/auth/sessions");
  const form = useSubmit();
  const notify = useNotify();
  const close = (path: string, message: string) => void form.run(async () => {
    await api.write(path, "DELETE", {});
    notify(message);
  });
  return (
    <>
      <h1>Пристрої</h1>
      <Section title="Активні сеанси" text="Якщо не впізнаєте пристрій, закрийте його сеанс і змініть пароль.">
        <Load resource={resource}>{(items) => <>
          <ul className="device-list">{[...items].sort((a, b) => Number(b.current) - Number(a.current)).map((item) => <li key={item.id}><p><b>{device(item.user_agent)}</b>{item.current && <span className="status status-published">Цей пристрій</span>}<small>{[item.ip, `активність ${dateTime(item.last_seen_at)}`, `вхід ${dateTime(item.created_at)}`].filter(Boolean).join(" · ")}</small></p>{!item.current && <button className="button" disabled={form.busy} aria-label={`Закрити сеанс: ${device(item.user_agent)}, ${dateTime(item.created_at)}`} onClick={() => close(`/auth/sessions/${item.id}`, "Сеанс закрито")}>Закрити</button>}</li>)}</ul>
          {form.error && <p className="inline-error" role="alert">{form.error}</p>}
          {items.length > 1 && <div className="actions"><button className="button danger" disabled={form.busy} onClick={() => close("/auth/sessions", "Інші сеанси закрито")}>Закрити всі інші</button></div>}
        </>}</Load>
      </Section>
    </>
  );
}
export function Activity() {
  const [page, setPage] = useState(1);
  const resource = useResource<Page<SecurityEvent>>(`/account/events?page=${page}`);
  return (
    <>
      <h1>Активність</h1>
      <Section title="Журнал безпеки" text="Входи та зміни захисту за останні 180 днів.">
        <Load resource={resource}>{(data) => data.items.length ? <><EventList items={data.items} /><Pager page={data.page} pages={data.pages} onChange={setPage} /></> : <Empty title="Подій ще не було" />}</Load>
      </Section>
    </>
  );
}

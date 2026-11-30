import { useState } from "react";
import { useResource } from "../../shared/api";
import { localDay } from "../../shared/lib";
import { Load, PageLink } from "../../shared/ui";

interface Entry { id: number; title: string; status: string; hue: number; at: string; day: string }
const time = new Intl.DateTimeFormat("uk-UA", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });
const weekday = new Intl.DateTimeFormat("uk-UA", { weekday: "long", timeZone: "UTC" });
export function CalendarPage() {
  const today = localDay(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const resource = useResource<Entry[]>(`/manage/calendar?month=${month}`);
  const [year = 2026, index = 1] = month.split("-").map(Number);
  const shift = (step: number) => setMonth(new Date(Date.UTC(year, index - 1 + step, 1)).toISOString().slice(0, 7));
  const days = new Date(Date.UTC(year, index, 0)).getUTCDate(), offset = (new Date(Date.UTC(year, index - 1, 1)).getUTCDay() + 6) % 7;
  const label = new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(year, index - 1, 1));
  return (
    <><header className="work-head"><h1>Календар</h1><div className="actions"><button className="button" disabled={month === today.slice(0, 7)} onClick={() => setMonth(today.slice(0, 7))}>Сьогодні</button><button className="button" aria-label="Попередній місяць" onClick={() => shift(-1)}>Попередній</button><b className="month" role="status">{label}</b><button className="button" aria-label="Наступний місяць" onClick={() => shift(1)}>Наступний</button></div></header>
    <Load resource={resource}>{(entries) => <ol className="calendar">{["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"].map((day) => <li key={day} className="weekday" aria-hidden="true">{day}</li>)}{Array.from({ length: days }, (_, number) => {
      const day = `${month}-${String(number + 1).padStart(2, "0")}`, items = entries.filter((entry) => entry.day === day);
      return <li key={day} className={`${day === today ? "today" : ""} ${items.length ? "busy" : ""}`} style={number === 0 ? { gridColumnStart: offset + 1 } : undefined}><time dateTime={day} aria-current={day === today ? "date" : undefined}><span className="sr">{weekday.format(new Date(`${day}T12:00:00Z`))}, </span>{number + 1}</time>{items.map((item) => <PageLink key={item.id} view="editor" params={{ id: item.id }} className={item.status}><span>{time.format(new Date(item.at))}</span> {item.title}</PageLink>)}</li>;
    })}</ol>}</Load></>
  );
}

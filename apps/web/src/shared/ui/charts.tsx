import { useId, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { localDay, number, shortDate } from "../lib";
import { Table } from "./table";

export function AreaChart({ data }: { data: { day: string; views: number }[] }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const width = 1000, height = 260, top = 14, bottom = 28;
  const peak = Math.max(1, ...data.map((item) => item.views));
  const step = 10 ** Math.floor(Math.log10(peak)) / 2, max = Math.ceil(peak / step) * step;
  const x = (index: number) => (data.length < 2 ? width / 2 : (index / (data.length - 1)) * width);
  const y = (value: number) => top + (1 - value / max) * (height - top - bottom);
  const points = data.map((item, index) => `${index ? "L" : "M"}${x(index)},${y(item.views)}`);
  const line = points.join("");
  const item = active === null ? undefined : data[active];
  const total = data.reduce((sum, entry) => sum + entry.views, 0);
  const last = data.length - 1;
  const labels = data.map((entry, index) => ({ day: entry.day, index })).filter(({ index }) => index % Math.max(1, Math.ceil(data.length / 6)) === 0);
  const final = data[last], before = data[last - 1];
  const partial = final && before && localDay(new Date(final.day)) === localDay(new Date()) ? `M${x(last - 1)},${y(before.views)}L${x(last)},${y(final.views)}` : "";
  const keys = (event: KeyboardEvent) => {
    const current = active ?? last;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") setActive(Math.max(0, current - 1));
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") setActive(Math.min(last, current + 1));
    else if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(last);
    else if (event.key === "Escape") setActive(null);
    else return;
    event.preventDefault();
  };
  if (!data.length) return <p className="notice">Даних за цей період немає.</p>;
  const spoken = data[active ?? last];
  return (
    <>
    <div className="chart" role="slider" tabIndex={0} aria-label={`Перегляди за днями. За період: ${number(total)}, найбільше за день ${number(peak)}`} aria-valuemin={1} aria-valuemax={data.length} aria-valuenow={(active ?? last) + 1} aria-valuetext={spoken && `${shortDate(spoken.day)}: ${number(spoken.views)}`} onKeyDown={keys} onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setActive(last); }} onBlur={() => setActive(null)} onPointerLeave={() => setActive(null)} onPointerMove={(event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      setActive(Math.min(data.length - 1, Math.max(0, Math.round(((event.clientX - rect.left) / rect.width) * (data.length - 1)))));
    }}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="var(--tint)" stopOpacity=".75" /><stop offset="1" stopColor="var(--tint)" stopOpacity="0" /></linearGradient></defs>
        {[0, 0.5, 1].map((part) => <line key={part} x2={width} y1={y(max * part)} y2={y(max * part)} className="chart-grid" vectorEffect="non-scaling-stroke" />)}
        <path d={`${line}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${id})`} />
        <path d={partial ? points.slice(0, -1).join("") : line} className="chart-line" vectorEffect="non-scaling-stroke" />
        {partial && <path d={partial} className="chart-line chart-partial" vectorEffect="non-scaling-stroke" />}
        {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={height - bottom} className="chart-cursor" vectorEffect="non-scaling-stroke" />}
      </svg>
      {[0.5, 1].map((part) => <span key={part} className="chart-value" style={{ top: `${(y(max * part) / height) * 100}%` }}>{number(max * part)}</span>)}
      <div className="chart-days">{labels.map((entry) => <span key={entry.day} style={{ left: `${(x(entry.index) / width) * 100}%`, translate: `${-(x(entry.index) / width) * 100}% 0` }}>{shortDate(entry.day)}</span>)}</div>
      {item && active !== null && <span className="chart-tip" style={{ left: `${Math.min(86, Math.max(8, (x(active) / width) * 100))}%` }}><b>{number(item.views)}</b> {shortDate(item.day)}</span>}
    </div>
    {partial && <p className="chart-note">Пунктир: сьогодні, день ще триває</p>}
    <details className="chart-data"><summary>Показати дані таблицею</summary><Table label="Перегляди за днями" columns={[{ label: "День" }, { label: "Перегляди", numeric: true }]} rows={data.map((entry) => ({ key: entry.day, cells: [shortDate(entry.day), number(entry.views)] }))} /></details>
    </>
  );
}
export function Bars({ data }: { data: { name: string; views: number }[] }) {
  const max = Math.max(1, ...data.map((item) => item.views));
  return <ol className="bars">{data.map((item) => <li key={item.name}><span>{item.name}</span><b>{number(item.views)}</b><i aria-hidden="true" style={{ "--size": item.views / max } as CSSProperties} /></li>)}</ol>;
}

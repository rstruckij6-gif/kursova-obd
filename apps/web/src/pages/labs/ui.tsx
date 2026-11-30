import { useState } from "react";
import { useResource } from "../../shared/api";
import { downloadCsv, plural } from "../../shared/lib";
import { Load, Table } from "../../shared/ui";

interface Query { stage: number; id: number; title: string; sql: string }
interface Result extends Query { fields: string[]; rows: Record<string, unknown>[] }
interface Column { table_name: string; column_name: string; data_type: string; is_nullable: string }
const show = (value: unknown) => value === null ? "NULL" : typeof value === "object" ? JSON.stringify(value) : String(value);
export function LabsPage() {
  const [current, setCurrent] = useState<string>("4-1");
  const list = useResource<Query[]>("/manage/labs");
  const [stage, query] = current.split("-");
  const result = useResource<Result>(current === "schema" ? null : `/manage/labs/run?stage=${stage}&query=${query}`);
  const schema = useResource<Column[]>(current === "schema" ? "/manage/labs/schema" : null);
  return (
    <><header className="work-head"><h1>SQL-запити</h1><button className="button" aria-pressed={current === "schema"} onClick={() => setCurrent("schema")}>Структура бази</button></header>
    <div className="labs"><Load resource={list}>{(items) => <nav aria-label="Запити">{[4, 5, 6, 7].map((number) => <section key={number}><h2>Лабораторна {number}</h2>{items.filter((item) => item.stage === number).map((item) => <button key={item.id} aria-pressed={current === `${number}-${item.id}`} onClick={() => setCurrent(`${number}-${item.id}`)}>{item.title}</button>)}</section>)}</nav>}</Load>
    <div>{current === "schema" ? <Load resource={schema}>{(columns) => <Table label="Структура бази" rowHeader={false} columns={[{ label: "Таблиця" }, { label: "Поле" }, { label: "Тип" }, { label: "NULL" }]} rows={columns.map((item) => ({ key: `${item.table_name}.${item.column_name}`, cells: [item.table_name, item.column_name, item.data_type, item.is_nullable === "YES" ? "так" : "ні"] }))} />}</Load> : <Load resource={result}>{(data) => <><header className="work-head small"><h2>{data.title}</h2><button className="button" onClick={() => downloadCsv([data.fields, ...data.rows.map((row) => data.fields.map((field) => show(row[field])))], `lab-${current}.csv`)}>Завантажити CSV</button></header><pre role="region" tabIndex={0} aria-label="Текст запиту"><code>{data.sql}</code></pre><p className="count" role="status">{plural(data.rows.length, "рядок", "рядки", "рядків")}</p><Table label={data.title} rowHeader={false} columns={data.fields.map((label) => ({ label }))} rows={data.rows.map((row, index) => ({ key: index, cells: data.fields.map((field) => show(row[field])) }))} /></>}</Load>}</div></div></>
  );
}

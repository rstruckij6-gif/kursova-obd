import { useState } from "react";
import type { Taxonomy } from "../../entities/article";
import { TaxonomyEditor } from "../../features/taxonomy-editor";
import type { Kind, TaxonomyItem } from "../../features/taxonomy-editor";
import { api, useResource } from "../../shared/api";
import { Confirm, Load, Table, useNotify } from "../../shared/ui";

const kinds: Record<Kind, string> = { authors: "Автори", categories: "Рубрики", tags: "Теги", briefs: "Стрічка" };
type Row = TaxonomyItem & { id: number; total: number };
function rowsOf(data: Taxonomy, kind: Kind): Row[] {
  const empty = { description: "", position: "", hue: 220, is_active: true };
  if (kind === "briefs") return data.briefs.map((item) => ({ ...empty, id: item.id, total: 0, name: item.title, slug: "", description: item.body }));
  if (kind === "authors") return data.authors.map((item) => ({ ...empty, ...item, name: item.full_name, description: item.bio }));
  return kind === "categories" ? data.categories.map((item) => ({ ...empty, ...item })) : data.tags.map((item) => ({ ...empty, ...item }));
}
export function TaxonomyPage() {
  const [kind, setKind] = useState<Kind>("authors");
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [remove, setRemove] = useState<Row | null>(null);
  const resource = useResource<Taxonomy>("/taxonomy");
  const notify = useNotify();
  return (
    <><header className="work-head"><h1>Довідники</h1><button className="button primary" onClick={() => setEdit("new")}>Додати запис</button></header>
    <div className="tabs" role="group" aria-label="Довідник">{(Object.keys(kinds) as Kind[]).map((value) => <button key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>{kinds[value]}</button>)}</div>
    <Load resource={resource} skeleton="rows">{(data) => <Table label={kinds[kind]} columns={[{ label: "Назва" }, { label: "Адреса" }, { label: "Опис" }, { label: "Матеріали", numeric: true }, { label: "Дії", hidden: true }]} rows={rowsOf(data, kind).map((row) => ({ key: row.id, cells: [<>{row.name}{!row.is_active && <small>Неактивний</small>}</>, row.slug, row.position || row.description, row.total, <div className="actions"><button className="text-button" aria-label={`Змінити: ${row.name}`} onClick={() => setEdit(row)}>Змінити</button><button className="text-button danger-text" aria-label={`Видалити: ${row.name}`} onClick={() => setRemove(row)}>Видалити</button></div>] }))} />}</Load>
    {edit && <TaxonomyEditor kind={kind} item={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    {remove && <Confirm title="Видалити запис?" text={kind === "tags" ? `Тег «${remove.name}» зникне з усіх статей.` : kind === "briefs" ? `«${remove.name}» зникне зі стрічки.` : `«${remove.name}» можна видалити, лише якщо немає пов'язаних статей.`} action="Видалити" onClose={() => setRemove(null)} onConfirm={async () => { await api.write(`/manage/taxonomy/${kind}/${remove.id}`, "DELETE", {}); notify("Запис видалено"); setRemove(null); }} />}</>
  );
}

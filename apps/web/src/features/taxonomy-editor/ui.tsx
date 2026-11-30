import { useState } from "react";
import { api } from "../../shared/api";
import { slugify } from "../../shared/lib";
import { Field, Modal, onSubmit, useNotify, useSubmit } from "../../shared/ui";

export type Kind = "authors" | "categories" | "tags" | "briefs";
export interface TaxonomyItem { id?: number; name: string; slug: string; description: string; position: string; hue: number; is_active: boolean }
export function TaxonomyEditor({ kind, item, onClose }: { kind: Kind; item?: TaxonomyItem; onClose: () => void }) {
  const [values, setValues] = useState<TaxonomyItem>(item ?? { name: "", slug: "", description: "", position: "", hue: 220, is_active: true });
  const form = useSubmit();
  const notify = useNotify();
  const submit = () => void form.run(async () => {
    const { name, slug, description, hue, position, is_active } = values;
    const body = kind === "briefs" ? { title: name, body: description } : kind === "authors" ? { full_name: name, slug, position, bio: description, is_active } : kind === "categories" ? { name, slug, description, hue } : { name, slug };
    await api.write(`/manage/taxonomy/${kind}${item?.id ? `/${item.id}` : ""}`, item?.id ? "PATCH" : "POST", body);
    notify("Запис збережено");
    onClose();
  });
  const set = (next: Partial<TaxonomyItem>) => setValues({ ...values, ...next });
  return (
    <Modal title={item ? "Змінити запис" : "Новий запис"} onClose={onClose}>
      <form onSubmit={onSubmit(submit)}>
        <Field label={kind === "authors" ? "Ім'я" : "Назва"} error={form.fields.name ?? form.fields.full_name ?? form.fields.title}><input required minLength={2} maxLength={kind === "briefs" ? 160 : kind === "authors" ? 100 : kind === "categories" ? 60 : 40} value={values.name} onChange={(event) => set({ name: event.target.value, ...(!item && values.slug === slugify(values.name) ? { slug: slugify(event.target.value) } : {}) })} /></Field>
        {kind !== "briefs" && <Field label="Адреса" error={form.fields.slug}><input required maxLength={kind === "tags" ? 60 : 80} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={values.slug} onChange={(event) => set({ slug: event.target.value })} /></Field>}
        {kind === "authors" && <Field label="Посада" error={form.fields.position}><input required minLength={2} maxLength={100} value={values.position} onChange={(event) => set({ position: event.target.value })} /></Field>}
        {kind !== "tags" && <Field label={kind === "authors" ? "Про автора" : kind === "briefs" ? "Текст" : "Опис"} error={form.fields.description ?? form.fields.bio}><textarea rows={3} maxLength={kind === "authors" ? 2000 : kind === "briefs" ? 600 : 240} value={values.description} onChange={(event) => set({ description: event.target.value })} /></Field>}
        {kind === "authors" && <label className="check"><input type="checkbox" checked={values.is_active} onChange={(event) => set({ is_active: event.target.checked })} /> Активний автор</label>}
        {form.error && <p className="inline-error" role="alert">{form.error}</p>}
        <div className="actions"><button className="button primary" disabled={form.busy}>Зберегти</button><button type="button" className="button" onClick={onClose}>Скасувати</button></div>
      </form>
    </Modal>
  );
}

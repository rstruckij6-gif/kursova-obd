import { useEffect, useRef, useState } from "react";
import type { Media, StatusChange, Taxonomy } from "../../entities/article";
import { useSession } from "../../entities/session";
import { MediaPicker } from "./media";
import { BodyEditor } from "./body";
import { api } from "../../shared/api";
import { dateTime, localDay, openPage, setLeaveGuard, slugify, statusLabels } from "../../shared/lib";
import { Confirm, Cover, Field, Modal, onSubmit, PageLink, Prose, Status, useNotify, useSubmit } from "../../shared/ui";

export interface EditableArticle {
  id: number; title: string; slug: string; lead: string; body: string; author_id: number; category_id: number; cover_seed: number; is_featured: boolean; tag_ids: number[];
  status: string; scheduled_at: string | null; version: number; history: StatusChange[];
  cover: Media | null; revisions: Revision[];
}
interface Revision { id: number; title: string; lead: string; body: string; saved_at: string; display_name: string | null }
const transitions: Record<string, { status: string; label: string; author?: boolean }[]> = {
  draft: [{ status: "review", label: "На перевірку", author: true }, { status: "scheduled", label: "Запланувати" }, { status: "published", label: "Опублікувати" }],
  review: [{ status: "draft", label: "Повернути в чернетки", author: true }, { status: "scheduled", label: "Запланувати" }, { status: "published", label: "Опублікувати" }],
  scheduled: [{ status: "draft", label: "Зняти з плану" }, { status: "published", label: "Опублікувати зараз" }],
  published: [{ status: "archived", label: "До архіву" }],
  archived: [{ status: "draft", label: "Повернути в чернетки" }, { status: "published", label: "Опублікувати знову" }],
};
function ScheduleModal({ onSchedule, onClose }: { onSchedule: (value: string) => Promise<void>; onClose: () => void }) {
  const [value, setValue] = useState(`${localDay(new Date(Date.now() + 86400000))}T09:00`);
  const form = useSubmit();
  return <Modal title="Запланувати публікацію" onClose={onClose}><form onSubmit={onSubmit(() => void form.run(() => onSchedule(new Date(value).toISOString())))}><Field label="Дата й час" error={form.fields.scheduled_at ?? form.error} hint="Стаття з'явиться на сайті автоматично"><input type="datetime-local" required value={value} onChange={(event) => setValue(event.target.value)} /></Field><div className="actions"><button className="button primary" disabled={form.busy}>Запланувати</button><button type="button" className="button" onClick={onClose}>Скасувати</button></div></form></Modal>;
}
export function ArticleEditor({ article, taxonomy }: { article?: EditableArticle; taxonomy: Taxonomy }) {
  const { user } = useSession();
  const admin = user?.role === "admin";
  const [values, setValues] = useState(() => ({
    title: article?.title ?? "", slug: article?.slug ?? "", lead: article?.lead ?? "", body: article?.body ?? "",
    author_id: article?.author_id ?? user?.author_id ?? (admin ? 0 : taxonomy.authors.find((item) => item.is_active)?.id ?? 0), category_id: article?.category_id ?? 0,
    cover_id: article?.cover?.id ?? null,
    cover_seed: article?.cover_seed ?? Math.floor(Math.random() * 100000) + 1, is_featured: article?.is_featured ?? false, tag_ids: article?.tag_ids ?? [],
  }));
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dialog, setDialog] = useState<"schedule" | "delete" | "cover" | null>(null);
  const [cover, setCover] = useState(article?.cover ?? null);
  const [bodyKey, setBodyKey] = useState(0);
  const [leave, setLeave] = useState<((allowed: boolean) => void) | null>(null);
  const finishLeave = (allowed: boolean) => {
    leave?.(allowed);
    setLeave(null);
  };
  const edits = useRef(0);
  const version = useRef(article?.version ?? 1);
  const form = useSubmit();
  const notify = useNotify();
  const locked = Boolean(article && !admin && article.status !== "draft");
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => {
    setDirty(true);
    edits.current += 1;
    setValues((current) => ({ ...current, [key]: value, ...(key === "title" && !article && current.slug === slugify(current.title) ? { slug: slugify(String(value)) } : {}) }));
  };
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    setLeaveGuard(() => new Promise<boolean>((resolve) => setLeave(() => resolve)));
    window.addEventListener("beforeunload", warn);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);
  const persist = async () => {
    if (!article) {
      const result = await api.write<{ id: number }>("/manage/articles", "POST", values);
      setLeaveGuard(null);
      notify("Чернетку створено");
      openPage("editor", { id: result.id });
      return article;
    }
    const before = edits.current;
    const result = await api.write<{ version: number }>(`/manage/articles/${article.id}`, "PATCH", { ...values, version: version.current });
    version.current = result.version;
    if (edits.current === before) setDirty(false);
    return result;
  };
  const save = () => void form.run(async () => { await persist(); if (article) notify("Зміни збережено"); });
  const move = async (status: string, scheduled_at?: string) => {
    if (!article) return;
    if (dirty) await persist();
    await api.write(`/manage/articles/${article.id}/status`, "POST", { status, version: version.current, scheduled_at });
    version.current += 1;
    setDialog(null);
    notify(`Статус: ${statusLabels[status] ?? status}`);
  };
  useEffect(() => {
    if (!dirty || !article || article.status !== "draft" || locked || values.title.trim().length < 3) return;
    const timer = window.setTimeout(() => void form.run(async () => { await persist(); }), 3000);
    return () => window.clearTimeout(timer);
  }, [values, dirty]);
  useEffect(() => {
    if (locked) return;
    const keys = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.code !== "KeyS") return;
      event.preventDefault();
      if (!event.repeat && !document.querySelector("dialog[open]")) document.querySelector<HTMLFormElement>("#article-form")?.requestSubmit();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [locked]);
  const restore = (item: Revision) => {
    setValues({ ...values, title: item.title, lead: item.lead, body: item.body });
    edits.current += 1;
    setDirty(true);
    setBodyKey(bodyKey + 1);
    notify("Версію відкрито. Збережіть, щоб застосувати");
  };
  const actions = (article ? transitions[article.status] ?? [] : []).filter((item) => admin || item.author);
  return (
    <>
      <header className="work-head editor-head">
        <div><h1>{article ? "Редагування" : "Нова стаття"}</h1>{article && <Status value={article.status} />}<span className="muted" role="status">{form.busy ? "Зберігаємо" : dirty ? "Є незбережені зміни" : article ? "Усе збережено" : "Ще не збережено"}</span></div>
        <div className="actions">
          <button className="button" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? "До тексту" : "Перегляд"}</button>
          {!locked && <button className={article ? "button" : "button primary"} form="article-form" aria-keyshortcuts="Control+S" title="Ctrl+S" aria-busy={form.busy} disabled={form.busy}>Зберегти</button>}
          {actions.map((item) => <button key={item.status} className={item.status === "published" ? "button primary" : "button"} disabled={form.busy} onClick={() => item.status === "scheduled" ? setDialog("schedule") : void form.run(() => move(item.status))}>{item.label}</button>)}
        </div>
      </header>
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      {locked && <p className="notice">Матеріал у роботі редакції. Щоб змінити текст, поверніть його в чернетки.</p>}
      {article?.status === "scheduled" && article.scheduled_at && <p className="notice">Публікація: {dateTime(article.scheduled_at)}</p>}
      <form id="article-form" className="editor" onSubmit={onSubmit(save)}>
        {preview ? <div className="editor-preview"><Cover seed={values.cover_seed} photo={cover?.key} /><h2 className="preview-title">{values.title || "Без назви"}</h2><p className="preview-lead">{values.lead}</p><Prose body={values.body} /></div> : <fieldset disabled={locked} className="editor-main">
          <Field label="Заголовок" error={form.fields.title}><textarea className="title-input" rows={2} required minLength={3} maxLength={160} value={values.title} onChange={(event) => set("title", event.target.value.replaceAll("\n", " "))} /></Field>
          <Field label="Лід" error={form.fields.lead} hint={`${values.lead.length} з 400`}><textarea rows={3} maxLength={400} value={values.lead} onChange={(event) => set("lead", event.target.value)} /></Field>
          <div className={form.fields.body ? "field invalid" : "field"}><span>Текст</span><BodyEditor key={bodyKey} value={values.body} editable={!locked} onChange={(body) => set("body", body)} />{form.fields.body && <small role="alert">{form.fields.body}</small>}</div>
        </fieldset>}
        <aside><fieldset disabled={locked}>
          <div className="cover-picker"><Cover seed={values.cover_seed} photo={cover?.key} sizes="310px" /><div className="actions"><button type="button" className="button" onClick={() => setDialog("cover")}>Обрати фото</button>{cover ? <button type="button" className="button" onClick={() => { setCover(null); set("cover_id", null); }}>Рельєф</button> : <button type="button" className="button" onClick={() => set("cover_seed", Math.floor(Math.random() * 100000) + 1)}>Інший рельєф</button>}</div></div>
          <Field label="Адреса сторінки" error={form.fields.slug} hint={`/article/${values.slug || "nazva-statti"}`}><input required maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={values.slug} onChange={(event) => set("slug", event.target.value)} /></Field>
          <Field label="Рубрика" error={form.fields.category_id}><select required value={values.category_id || ""} onChange={(event) => set("category_id", Number(event.target.value))}>{!values.category_id && <option value="">Оберіть рубрику</option>}{taxonomy.categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
          {admin && <Field label="Автор" error={form.fields.author_id}><select required value={values.author_id || ""} onChange={(event) => set("author_id", Number(event.target.value))}>{!values.author_id && <option value="">Оберіть автора</option>}{taxonomy.authors.filter((item) => item.is_active || item.id === values.author_id).map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></Field>}
          <div className="field"><span id="tags-label">Теги</span><div className="tag-picker" role="group" aria-labelledby="tags-label">{taxonomy.tags.map((tag) => <button key={tag.id} type="button" aria-pressed={values.tag_ids.includes(tag.id)} onClick={() => set("tag_ids", values.tag_ids.includes(tag.id) ? values.tag_ids.filter((id) => id !== tag.id) : [...values.tag_ids, tag.id])}>{tag.name}</button>)}</div>{form.fields.tag_ids && <small role="alert">{form.fields.tag_ids}</small>}</div>
        </fieldset>
        {article && <section className="history"><h2>Історія</h2><ol>{article.history.map((item) => <li key={item.id}><Status value={item.new_status} /><span>{item.display_name ?? "Система"}, {dateTime(item.changed_at)}</span></li>)}</ol></section>}
        {article && article.revisions.length > 0 && <section className="history"><h2>Версії тексту</h2><ol>{article.revisions.map((item) => <li key={item.id}><button type="button" className="text-button" disabled={locked} onClick={() => restore(item)}>{dateTime(item.saved_at)}</button><span>{item.display_name ?? "Система"}</span></li>)}</ol></section>}
        {article?.status === "published" && <PageLink view="article" params={{ slug: article.slug }} className="underlined">Відкрити на сайті</PageLink>}
        {article?.status === "draft" && <button type="button" className="text-button danger-text" onClick={() => setDialog("delete")}>Видалити чернетку</button>}
        </aside>
      </form>
      {leave && <Confirm title="Вийти без збереження?" text="Незбережені зміни буде втрачено." action="Вийти" onClose={() => finishLeave(false)} onConfirm={async () => finishLeave(true)} />}
      {dialog === "schedule" && <ScheduleModal onClose={() => setDialog(null)} onSchedule={(value) => move("scheduled", value)} />}
      {dialog === "cover" && <MediaPicker onClose={() => setDialog(null)} onPick={(item) => { setCover(item); set("cover_id", item.id); setDialog(null); }} />}
      {dialog === "delete" && article && <Confirm title="Видалити чернетку?" text={`«${article.title}» буде видалено без можливості відновлення.`} action="Видалити" onClose={() => setDialog(null)} onConfirm={async () => { await api.write(`/manage/articles/${article.id}`, "DELETE", {}); setLeaveGuard(null); notify("Чернетку видалено"); openPage("articles"); }} />}
    </>
  );
}

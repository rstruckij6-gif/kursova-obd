import { useState } from "react";
import { useSession } from "../../entities/session";
import { api, useResource } from "../../shared/api";
import { dateTime, plural } from "../../shared/lib";
import { Field, Load, Modal, onSubmit, PageLink, useNotify, useSubmit } from "../../shared/ui";

interface Comment { id: number; parent_id: number | null; body: string; status: string; created_at: string; display_name: string; role: string; likes: number; liked: boolean }

function CommentForm({ slug, parentId, onDone }: { slug: string; parentId?: number; onDone?: () => void }) {
  const [body, setBody] = useState("");
  const form = useSubmit();
  const notify = useNotify();
  const submit = () => void form.run(async () => {
    const result = await api.write<{ status: string }>(`/articles/${slug}/comments`, "POST", { body, parent_id: parentId ?? null });
    setBody("");
    notify(result.status === "approved" ? "Коментар опубліковано" : "Коментар надіслано на модерацію");
    onDone?.();
  });
  return (
    <form className="comment-form" onSubmit={onSubmit(submit)}>
      <Field label={parentId ? "Відповідь" : "Ваш коментар"} error={form.fields.body ?? form.error}><textarea rows={parentId ? 3 : 4} required minLength={2} maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} /></Field>
      <div className="actions"><button className="button primary" disabled={form.busy} aria-busy={form.busy}>Надіслати</button>{onDone && <button type="button" className="button" onClick={onDone}>Скасувати</button>}</div>
    </form>
  );
}
function ReportModal({ id, onClose }: { id: number; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const form = useSubmit();
  const notify = useNotify();
  const submit = () => void form.run(async () => {
    await api.write(`/comments/${id}/report`, "POST", { reason });
    notify("Скаргу передано модераторам");
    onClose();
  });
  return <Modal title="Поскаржитися на коментар" onClose={onClose}><form onSubmit={onSubmit(submit)}><Field label="Що не так" error={form.fields.reason ?? form.error}><textarea rows={3} required minLength={3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} /></Field><div className="actions"><button className="button primary" disabled={form.busy}>Надіслати</button><button type="button" className="button" onClick={onClose}>Скасувати</button></div></form></Modal>;
}
export function Comments({ slug }: { slug: string }) {
  const resource = useResource<Comment[]>(`/articles/${slug}/comments`);
  const { user } = useSession();
  const [report, setReport] = useState<number | null>(null);
  const notify = useNotify();
  const like = (comment: Comment) => {
    if (!user) notify("Увійдіть, щоб оцінювати коментарі");
    else api.write(`/comments/${comment.id}/like`, "POST", { on: !comment.liked }).catch((error: unknown) => notify(error instanceof Error ? error.message : "Не вдалося оцінити", true));
  };
  const [reply, setReply] = useState<number | null>(null);
  const item = (comment: Comment, replies: Comment[]) => (
    <li key={comment.id}>
      <header><b>{comment.display_name}</b>{comment.role !== "reader" && <span className="badge">Редакція</span>}<time dateTime={comment.created_at}>{dateTime(comment.created_at)}</time>{comment.status === "pending" && <span className="badge waiting">Очікує модерації</span>}</header>
      <p>{comment.body}</p>
      {comment.status === "approved" && <div className="comment-tools"><button className="text-button" aria-pressed={comment.liked} onClick={() => like(comment)}>Корисно{comment.likes > 0 && ` (${comment.likes})`}</button>{user && user.display_name !== comment.display_name && <button className="text-button" aria-label={`Поскаржитися на коментар: ${comment.display_name}`} onClick={() => setReport(comment.id)}>Поскаржитися</button>}</div>}
      {user && comment.status === "approved" && comment.parent_id === null && (reply === comment.id ? <CommentForm slug={slug} parentId={comment.id} onDone={() => setReply(null)} /> : <button className="text-button" aria-label={`Відповісти: ${comment.display_name}`} onClick={() => setReply(comment.id)}>Відповісти</button>)}
      {replies.length > 0 && <ul>{replies.map((child) => item(child, []))}</ul>}
    </li>
  );
  return (
    <section className="comments" aria-labelledby="comments-title">
      <Load resource={resource}>{(comments) => <>
        <h2 id="comments-title">{comments.length ? plural(comments.length, "коментар", "коментарі", "коментарів") : "Почніть розмову"}</h2>
        {user ? <CommentForm slug={slug} /> : <p className="notice">Щоб залишити коментар, <PageLink view="account" params={{ next: `article:${slug}` }}>увійдіть до акаунта</PageLink>.</p>}
        <ul className="thread">{comments.filter((comment) => comment.parent_id === null).map((comment) => item(comment, comments.filter((child) => child.parent_id === comment.id)))}</ul>
      </>}</Load>
      {report !== null && <ReportModal id={report} onClose={() => setReport(null)} />}
    </section>
  );
}

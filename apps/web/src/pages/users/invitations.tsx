import { useState } from "react";
import { roleLabels } from "../../entities/session";
import { useConfirmAccess } from "../../features/confirm-access";
import { api, useResource } from "../../shared/api";
import { dateTime } from "../../shared/lib";
import { Field, Load, Modal, onSubmit, useNotify, useSubmit } from "../../shared/ui";

interface Invitation { id: number; email: string; role: string; expires_at: string; expired: boolean; invited_by: string | null }

function InviteModal({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState({ email: "", role: "author" });
  const form = useSubmit();
  const notify = useNotify();
  const { confirmed, dialog } = useConfirmAccess();
  const submit = () => void form.run(async () => {
    await confirmed(() => api.write("/manage/invitations", "POST", values));
    notify("Запрошення надіслано");
    onClose();
  });
  return (
    <>
      <Modal title="Запросити до редакції" onClose={onClose}>
        <form onSubmit={onSubmit(submit)}>
          <Field label="Пошта" error={form.fields.email ?? form.error}><input type="email" required maxLength={100} value={values.email} onChange={(event) => setValues({ ...values, email: event.target.value })} /></Field>
          <Field label="Роль" hint={values.role === "admin" ? "Редактор керує всім сайтом і користувачами" : "Автор працює лише з власними матеріалами"}><select value={values.role} onChange={(event) => setValues({ ...values, role: event.target.value })}><option value="author">Автор</option><option value="admin">Редактор</option></select></Field>
          <div className="actions"><button className="button primary" disabled={form.busy}>Надіслати</button></div>
        </form>
      </Modal>
      {dialog}
    </>
  );
}
export function Invitations() {
  const resource = useResource<Invitation[]>("/manage/invitations");
  const [adding, setAdding] = useState(false);
  const form = useSubmit();
  const notify = useNotify();
  const revoke = (id: number) => void form.run(async () => {
    await api.write(`/manage/invitations/${id}`, "DELETE", {});
    notify("Запрошення відкликано");
  });
  return (
    <section className="panel">
      <header><h2>Запрошення</h2><button className="button primary" onClick={() => setAdding(true)}>Запросити</button></header>
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      <Load resource={resource}>{(items) => items.length ? <ul className="lines">{items.map((item) => <li key={item.id}><p><b>{item.email}</b> {roleLabels[item.role]}{item.invited_by && `, запросив ${item.invited_by}`}</p><div className="actions"><span className={item.expired ? "status" : "muted"}>{item.expired ? "Термін минув" : `до ${dateTime(item.expires_at)}`}</span><button className="text-button danger-text" disabled={form.busy} onClick={() => revoke(item.id)}>Відкликати</button></div></li>)}</ul> : <p className="muted">Активних запрошень немає</p>}</Load>
      {adding && <InviteModal onClose={() => setAdding(false)} />}
    </section>
  );
}

import { useState } from "react";
import { Avatar, device, EventList, roleLabels, useSession } from "../../entities/session";
import type { SecurityEvent } from "../../entities/session";
import { useConfirmAccess } from "../../features/confirm-access";
import { api, useResource } from "../../shared/api";
import { dateTime, longDate } from "../../shared/lib";
import { Field, Load, Modal, onSubmit, useNotify, useSubmit } from "../../shared/ui";

interface Details {
  id: number; email: string; display_name: string; role: string; bio: string; is_blocked: boolean; block_reason: string; avatar_key: string | null;
  created_at: string; email_verified_at: string | null; password_changed_at: string; mfa_enabled: boolean; deletion_at: string | null; deleted_at: string | null;
  sessions: { id: number; ip: string; user_agent: string; last_seen_at: string }[]; events: SecurityEvent[];
}
function Access({ account }: { account: Details }) {
  const [role, setRole] = useState(account.role);
  const [reason, setReason] = useState("");
  const form = useSubmit();
  const notify = useNotify();
  const { confirmed, dialog } = useConfirmAccess();
  const run = (work: () => Promise<unknown>, message: string) => void form.run(async () => {
    await confirmed(work);
    notify(message);
  });
  const url = `/manage/users/${account.id}`;
  const block = (is_blocked: boolean) => run(() => api.write(url, "PATCH", { role: account.role, is_blocked, block_reason: reason }), is_blocked ? "Акаунт заблоковано" : "Акаунт розблоковано");
  return (
    <>
      <div className="user-role">
        <Field label="Роль"><select value={role} onChange={(event) => setRole(event.target.value)}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <button className="button" disabled={form.busy || role === account.role} onClick={() => run(() => api.write(url, "PATCH", { role, is_blocked: account.is_blocked }), "Роль змінено")}>Змінити роль</button>
      </div>
      {account.is_blocked ? <div className="actions"><button className="button" disabled={form.busy} onClick={() => block(false)}>Розблокувати</button></div> : (
        <form className="user-role" onSubmit={onSubmit(() => block(true))}>
          <Field label="Причина блокування" hint="Користувач побачить її під час входу"><input required minLength={3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
          <button className="button danger" disabled={form.busy}>Заблокувати</button>
        </form>
      )}
      <div className="actions">
        <button className="button" disabled={form.busy || !account.sessions.length} onClick={() => run(() => api.write(`${url}/sessions`, "DELETE", {}), "Сеанси закрито")}>Закрити всі сеанси</button>
        {account.mfa_enabled && <button className="button" disabled={form.busy} onClick={() => run(() => api.write(`${url}/mfa`, "DELETE", {}), "Двофакторний вхід скинуто")}>Скинути двофакторний вхід</button>}
      </div>
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      {dialog}
    </>
  );
}
export function UserDetails({ id, onClose }: { id: number; onClose: () => void }) {
  const { user } = useSession();
  const resource = useResource<Details>(`/manage/users/${id}`);
  return (
    <Modal title="Акаунт" onClose={onClose} className="user-modal">
      <Load resource={resource}>{(account) => <>
        <div className="user-head"><Avatar name={account.display_name} avatarKey={account.avatar_key} large /><p><b>{account.display_name}</b><span>{account.email}</span><span>{account.email_verified_at ? "Пошту підтверджено" : "Пошту не підтверджено"}, двофакторний вхід {account.mfa_enabled ? "увімкнено" : "вимкнено"}</span><span>З нами від {longDate(account.created_at)}, пароль від {longDate(account.password_changed_at)}</span></p></div>
        {account.is_blocked && !account.deleted_at && <p className="inline-error">Заблоковано{account.block_reason && `: ${account.block_reason}`}</p>}
        {account.deletion_at && <p className="notice">{account.deleted_at ? `Видалено ${longDate(account.deleted_at)}` : `Буде видалено ${longDate(account.deletion_at)}`}</p>}
        {account.deleted_at ? null : account.id === user?.id ? <p className="notice">Це ваш акаунт. Власну роль і доступ змінити не можна.</p> : <Access key={`${account.role}${account.is_blocked}`} account={account} />}
        <section><h3>Сеанси</h3>{account.sessions.length ? <ul className="lines">{account.sessions.map((item) => <li key={item.id}><b>{device(item.user_agent)}</b><span>{[item.ip, dateTime(item.last_seen_at)].filter(Boolean).join(" · ")}</span></li>)}</ul> : <p className="muted">Немає активних сеансів</p>}</section>
        <section><h3>Останні події</h3>{account.events.length ? <EventList items={account.events} /> : <p className="muted">Подій ще не було</p>}</section>
      </>}</Load>
    </Modal>
  );
}

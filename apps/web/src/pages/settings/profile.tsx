import { useRef, useState } from "react";
import { Avatar, useSession } from "../../entities/session";
import type { User } from "../../entities/session";
import { useConfirmAccess } from "../../features/confirm-access";
import { api } from "../../shared/api";
import type { Resource } from "../../shared/api";
import { longDate } from "../../shared/lib";
import { Field, onSubmit, useNotify, useSubmit } from "../../shared/ui";
import { Section } from "./model";
import type { Overview } from "./model";

function Photo({ user }: { user: User }) {
  const { refresh } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const form = useSubmit();
  const notify = useNotify();
  const upload = (file: File | undefined) => {
    if (!file) return;
    void form.run(async () => {
      await api.upload("/account/avatar", file);
      await refresh();
      notify("Фото оновлено");
    });
  };
  const remove = () => void form.run(async () => {
    await api.write("/account/avatar", "DELETE", {});
    await refresh();
  });
  return (
    <Section title="Фото" text="JPEG, PNG, WebP або AVIF до 10 МБ. Обріжемо до квадрата.">
      <div className="photo-row">
        <Avatar name={user.display_name} avatarKey={user.avatar_key} large />
        <div className="actions">
          <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp,image/avif" aria-label="Фото профілю" onChange={(event) => { upload(event.target.files?.[0]); event.target.value = ""; }} />
          <button className="button" disabled={form.busy} onClick={() => input.current?.click()}>{user.avatar_key ? "Замінити" : "Завантажити"}</button>
          {user.avatar_key && <button className="text-button danger-text" disabled={form.busy} onClick={remove}>Прибрати</button>}
        </div>
      </div>
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
    </Section>
  );
}
function Email({ user, overview }: { user: User; overview: Resource<Overview> }) {
  const [email, setEmail] = useState("");
  const form = useSubmit();
  const notify = useNotify();
  const { confirmed, dialog } = useConfirmAccess();
  const submit = () => void form.run(async () => {
    await confirmed(() => api.write("/account/email", "POST", { email }));
    setEmail("");
    notify("Лист для підтвердження надіслано");
  });
  return (
    <Section title="Пошта" text="Адреса зміниться, коли ви відкриєте посилання з листа на нову пошту.">
      <p className="value-row"><span>{user.email}</span><span className={user.email_verified ? "status status-published" : "status"}>{user.email_verified ? "Підтверджено" : "Не підтверджено"}</span></p>
      {overview.data?.pending_email && <p className="notice">Очікуємо підтвердження: {overview.data.pending_email}</p>}
      <form onSubmit={onSubmit(submit)}>
        <Field label="Нова пошта" error={form.fields.email ?? form.error}><input type="email" required maxLength={100} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
        <div className="actions"><button className="button" disabled={form.busy}>Змінити пошту</button></div>
      </form>
      {dialog}
    </Section>
  );
}
export function Profile({ user, overview }: { user: User; overview: Resource<Overview> }) {
  const { refresh } = useSession();
  const [values, setValues] = useState({ display_name: user.display_name, bio: user.bio });
  const form = useSubmit();
  const notify = useNotify();
  const dirty = values.display_name !== user.display_name || values.bio !== user.bio;
  const submit = () => void form.run(async () => {
    await api.write("/auth/profile", "PATCH", values);
    await refresh();
    notify("Профіль оновлено");
  });
  return (
    <>
      <h1>Профіль</h1>
      <Photo user={user} />
      <Section title="Про вас" text={overview.data && `З ${longDate(overview.data.created_at)} ви з нами. Ім'я видно поруч із коментарями.`}>
        <form onSubmit={onSubmit(submit)}>
          <Field label="Ім'я" error={form.fields.display_name}><input required minLength={2} maxLength={80} autoComplete="name" value={values.display_name} onChange={(event) => setValues({ ...values, display_name: event.target.value })} /></Field>
          <Field label="Про себе" hint={`${values.bio.length} з 300`} error={form.fields.bio ?? (form.fields.display_name ? undefined : form.error)}><textarea rows={4} maxLength={300} value={values.bio} onChange={(event) => setValues({ ...values, bio: event.target.value })} /></Field>
          <div className="actions"><button className="button primary" disabled={form.busy || !dirty}>Зберегти</button></div>
        </form>
      </Section>
      <Email user={user} overview={overview} />
    </>
  );
}

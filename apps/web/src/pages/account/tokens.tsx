import { useEffect, useState } from "react";
import { roleLabels, useSession } from "../../entities/session";
import { api } from "../../shared/api";
import { openPage, useLocationParams } from "../../shared/lib";
import { Field, onSubmit, PageLink, useSubmit } from "../../shared/ui";
import { AuthLayout, Forward, Mark, PasswordInput } from "./layout";
import type { Scene } from "./layout";

const verifyScene: Scene = { first: "Одна пошта.", second: "Один власник.", text: "Підтверджена адреса допоможе повернути доступ і вчасно дізнатися про підозрілий вхід.", badge: "Захист акаунта", note: "Посилання спрацює лише раз", seed: 6310 };
const inviteScene: Scene = { first: "Вас чекають", second: "у редакції.", text: "Створіть акаунт, і розділ керування відкриється одразу.", badge: "Особисте запрошення", note: "Діє 7 днів і лише для вас", seed: 9127 };

function useToken(path: string) {
  const raw = useLocationParams().get("token") ?? "";
  const [token] = useState(raw);
  useEffect(() => { if (raw) window.history.replaceState(null, "", path); }, [raw, path]);
  return token;
}
export function VerifyPage() {
  const token = useToken("/verify");
  const { refresh, user } = useSession();
  const [email, setEmail] = useState("");
  const form = useSubmit();
  const submit = () => void form.run(async () => {
    setEmail((await api.write<{ email: string }>("/auth/verify", "POST", { token })).email);
    await refresh();
  });
  return (
    <AuthLayout scene={verifyScene}>
      <form className="auth-form" onSubmit={onSubmit(submit)}>
        <PageLink view="home" className="auth-logo"><Mark /> Контур</PageLink>
        <header><h1>{email ? "Пошту підтверджено" : "Підтвердження пошти"}</h1><p role="status">{email ? `Тепер ваша адреса: ${email}` : token ? "Натисніть кнопку, щоб підтвердити, що ця адреса ваша." : "Відкрийте посилання з листа повністю або запросіть нове в налаштуваннях."}</p></header>
        {form.error && <p className="inline-error" role="alert">{form.error}</p>}
        {!email && token ? <button className="auth-submit" disabled={form.busy}><span>Підтвердити</span><Forward /></button> : <PageLink view={user ? "settings" : "account"} className="auth-submit"><span>{user ? "До налаштувань" : "Увійти до акаунта"}</span><Forward /></PageLink>}
      </form>
    </AuthLayout>
  );
}
export function InvitePage() {
  const token = useToken("/invite");
  const { refresh } = useSession();
  const [invitation, setInvitation] = useState<{ email: string; role: string } | null>(null);
  const [values, setValues] = useState({ display_name: "", password: "" });
  const [failure, setFailure] = useState(token ? "" : "Відкрийте посилання з листа повністю.");
  const form = useSubmit();
  useEffect(() => {
    if (!token) return;
    let active = true;
    api.write<{ email: string; role: string }>("/auth/invitation", "POST", { token }).then(
      (value) => { if (active) setInvitation(value); },
      (error: unknown) => { if (active) setFailure(error instanceof Error ? error.message : "Не вдалося відкрити запрошення"); },
    );
    return () => { active = false; };
  }, [token]);
  const submit = () => void form.run(async () => {
    await api.write("/auth/invitation/accept", "POST", { token, ...values });
    await refresh();
    openPage("overview");
  });
  return (
    <AuthLayout scene={inviteScene}>
      <form className="auth-form" onSubmit={onSubmit(submit)}>
        <PageLink view="home" className="auth-logo"><Mark /> Контур</PageLink>
        <header><h1>{failure ? "Запрошення не діє" : "Запрошення"}</h1><p role="status">{failure || (invitation ? `${invitation.email}, роль: ${roleLabels[invitation.role] ?? invitation.role}` : "Перевіряємо посилання")}</p></header>
        {invitation && <>
          <Field label="Повне ім'я" error={form.fields.display_name}><input required minLength={2} maxLength={80} autoComplete="name" value={values.display_name} onChange={(event) => setValues({ ...values, display_name: event.target.value })} /></Field>
          <Field label="Пароль" error={form.fields.password}><PasswordInput required minLength={10} autoComplete="new-password" placeholder="Щонайменше 10 символів" value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })} /></Field>
          {form.error && <p className="inline-error" role="alert">{form.error}</p>}
          <button className="auth-submit" disabled={form.busy}><span>Прийняти запрошення</span><Forward /></button>
        </>}
        {failure && <PageLink view="home" className="auth-submit"><span>На головну</span><Forward /></PageLink>}
      </form>
    </AuthLayout>
  );
}

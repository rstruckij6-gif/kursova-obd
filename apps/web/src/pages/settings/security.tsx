import { useState } from "react";
import { useSession } from "../../entities/session";
import type { User } from "../../entities/session";
import { useConfirmAccess } from "../../features/confirm-access";
import { api } from "../../shared/api";
import type { Resource } from "../../shared/api";
import { longDate, plural } from "../../shared/lib";
import { Confirm, Field, Modal, onSubmit, useNotify, useSubmit } from "../../shared/ui";
import { Section } from "./model";
import type { Overview } from "./model";

const levels = ["Закороткий", "Слабкий", "Непоганий", "Надійний"];
function strength(value: string) {
  if (value.length < 10) return 0;
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u].filter((rule) => rule.test(value)).length;
  return new Set(value).size < 6 ? 1 : value.length >= 16 || (value.length >= 12 && kinds >= 3) ? 3 : kinds >= 2 ? 2 : 1;
}
function Password({ overview }: { overview: Resource<Overview> }) {
  const [values, setValues] = useState({ current: "", password: "" });
  const form = useSubmit();
  const notify = useNotify();
  const level = strength(values.password);
  const submit = () => void form.run(async () => {
    await api.write("/auth/password", "POST", values);
    setValues({ current: "", password: "" });
    notify("Пароль змінено, інші сеанси закрито");
  });
  return (
    <Section title="Пароль" text={<>{overview.data && `Остання зміна: ${longDate(overview.data.password_changed_at)} `}Після зміни всі інші пристрої доведеться увійти знову.</>}>
      <form onSubmit={onSubmit(submit)}>
        <Field label="Поточний пароль" error={form.fields.current}><input type="password" required autoComplete="current-password" maxLength={128} value={values.current} onChange={(event) => setValues({ ...values, current: event.target.value })} /></Field>
        <Field label="Новий пароль" hint={values.password ? levels[level] : "Від 10 символів"} error={form.fields.password ?? (form.fields.current ? undefined : form.error)}><input type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })} /></Field>
        {values.password && <meter className="strength" min={0} max={3} low={2} high={3} optimum={3} value={level} aria-label={`Надійність: ${levels[level] ?? ""}`} />}
        <div className="actions"><button className="button primary" disabled={form.busy}>Змінити пароль</button></div>
      </form>
    </Section>
  );
}
function Codes({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const notify = useNotify();
  const copy = () => void navigator.clipboard.writeText(codes.join("\n")).then(() => notify("Коди скопійовано"), () => notify("Не вдалося скопіювати", true));
  return (
    <Modal title="Резервні коди" onClose={onClose}>
      <p>Збережіть їх у надійному місці. Кожен код спрацює один раз, якщо телефон недоступний. Більше ми їх не покажемо.</p>
      <ul className="codes">{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
      <div className="actions"><button className="button primary" onClick={copy}>Копіювати</button><button className="button" onClick={onClose}>Я зберіг коди</button></div>
    </Modal>
  );
}
function Setup({ secret, uri, onClose, onDone }: { secret: string; uri: string; onClose: () => void; onDone: (codes: string[]) => void }) {
  const [code, setCode] = useState("");
  const form = useSubmit();
  const { confirmed, dialog } = useConfirmAccess();
  const submit = () => void form.run(async () => {
    const result = await confirmed(() => api.write<{ codes: string[] }>("/account/mfa/enable", "POST", { code }));
    onDone(result.codes);
  });
  return (
    <>
      <Modal title="Двофакторний вхід" onClose={onClose}>
        <ol className="steps">
          <li>Відкрийте застосунок для кодів: Google Authenticator, Microsoft Authenticator, 1Password чи інший.</li>
          <li>Додайте акаунт за ключем або <a className="underlined" href={uri}>відкрийте застосунок на цьому пристрої</a>.<code className="secret">{secret.match(/.{4}/g)?.join(" ")}</code></li>
          <li>Введіть код із застосунку.</li>
        </ol>
        <form onSubmit={onSubmit(submit)}>
          <Field label="Код із 6 цифр" error={form.fields.code ?? form.error}><input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} value={code} onChange={(event) => setCode(event.target.value)} /></Field>
          <div className="actions"><button className="button primary" disabled={form.busy}>Увімкнути</button></div>
        </form>
      </Modal>
      {dialog}
    </>
  );
}
function TwoFactor({ user, overview }: { user: User; overview: Resource<Overview> }) {
  const { refresh } = useSession();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [disabling, setDisabling] = useState(false);
  const form = useSubmit();
  const notify = useNotify();
  const { confirmed, dialog } = useConfirmAccess();
  const left = overview.data?.recovery_codes ?? 0;
  const start = () => void form.run(async () => setSetup(await confirmed(() => api.write<{ secret: string; uri: string }>("/account/mfa/setup", "POST", {}))));
  const renew = () => void form.run(async () => setCodes((await confirmed(() => api.write<{ codes: string[] }>("/account/mfa/codes", "POST", {}))).codes));
  const disable = async () => {
    setDisabling(false);
    await form.run(async () => {
      await confirmed(() => api.write("/account/mfa", "DELETE", {}));
      await refresh();
      notify("Двофакторний вхід вимкнено");
    });
  };
  const enabled = async (value: string[]) => {
    setSetup(null);
    setCodes(value);
    await refresh();
  };
  return (
    <Section title="Двофакторний вхід" text="Крім пароля, вхід попросить код із застосунку на телефоні. Навіть викрадений пароль не відкриє акаунт.">
      <p className="value-row"><span>Код із застосунку</span><span className={user.mfa_enabled ? "status status-published" : "status"}>{user.mfa_enabled ? "Увімкнено" : "Вимкнено"}</span></p>
      {user.mfa_enabled && overview.data && <p className={left < 3 ? "inline-error" : "muted"}>{left ? `Залишилося: ${plural(left, "резервний код", "резервні коди", "резервних кодів")}` : "Резервних кодів не залишилося. Створіть нові."}</p>}
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      <div className="actions">{user.mfa_enabled ? <><button className="button" disabled={form.busy} onClick={renew}>Нові резервні коди</button><button className="text-button danger-text" disabled={form.busy} onClick={() => setDisabling(true)}>Вимкнути</button></> : <button className="button primary" disabled={form.busy} onClick={start}>Увімкнути</button>}</div>
      {setup && <Setup {...setup} onClose={() => setSetup(null)} onDone={(value) => void enabled(value)} />}
      {codes && <Codes codes={codes} onClose={() => setCodes(null)} />}
      {disabling && <Confirm title="Вимкнути захист?" text="Для входу знову вистачить одного пароля, а резервні коди перестануть діяти." action="Вимкнути" onConfirm={disable} onClose={() => setDisabling(false)} />}
      {dialog}
    </Section>
  );
}
export function Security({ user, overview }: { user: User; overview: Resource<Overview> }) {
  return <><h1>Безпека</h1><TwoFactor user={user} overview={overview} /><Password overview={overview} /></>;
}

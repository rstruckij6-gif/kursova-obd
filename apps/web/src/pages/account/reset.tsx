import { useEffect, useState } from "react";
import { api } from "../../shared/api";
import { useLocationParams } from "../../shared/lib";
import { Field, onSubmit, PageLink, useSubmit } from "../../shared/ui";
import { AuthLayout, Back, Forward, Mark, PasswordInput, Steps } from "./layout";
import type { Scene } from "./layout";

const scenes: Record<"form" | "done" | "missing", Scene> = {
  form: { first: "Останній крок.", second: "Новий ключ.", text: "Після зміни пароля всі відкриті сеанси завершаться на кожному пристрої.", badge: "Захищене відновлення", note: "Посилання спрацює лише раз", seed: 2744 },
  done: { first: "Готово.", second: "Ласкаво просимо.", text: "Збережені статті, стеження й коментарі на місці.", badge: "Пароль змінено", note: "Старі сеанси закрито", seed: 9127 },
  missing: { first: "Посилання", second: "не спрацювало.", text: "Воно діє 30 хвилин і лише один раз. Надішлемо нове за кілька секунд.", badge: "Захищене відновлення", note: "Посилання спрацює лише раз", seed: 6310 },
};
export function ResetPage() {
  const raw = useLocationParams().get("token") ?? "";
  const [token] = useState(raw);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [state, setState] = useState<keyof typeof scenes>(raw ? "form" : "missing");
  const form = useSubmit();
  useEffect(() => { if (raw) window.history.replaceState(null, "", "/reset"); }, [raw]);
  const submit = () => {
    setMismatch(password !== repeat);
    if (password !== repeat) return;
    void form.run(async () => {
      await api.write("/auth/reset", "POST", { token, password });
      setState("done");
    });
  };
  const account = (label: string, className: string) => <PageLink view="account" className={className}><span>{label}</span><Forward /></PageLink>;
  return (
    <AuthLayout scene={scenes[state]}>
      <form key={state} className="auth-form" onSubmit={onSubmit(submit)}>
        {state === "form" && <Steps step={3} back={<PageLink view="account" className="auth-back"><Back /> До входу</PageLink>} />}
        <PageLink view="home" className="auth-logo"><Mark /> Контур</PageLink>
        {state === "form" && <>
          <header><h1>Новий пароль</h1><p>Придумайте пароль, якого не використовуєте на інших сайтах.</p></header>
          <Field label="Новий пароль" error={form.fields.password}><PasswordInput required minLength={10} autoComplete="new-password" placeholder="Щонайменше 10 символів" value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
          <Field label="Повторіть пароль" error={mismatch ? "Паролі не збігаються" : undefined}><PasswordInput required minLength={10} autoComplete="new-password" placeholder="Ще раз той самий" value={repeat} onChange={(event) => { setRepeat(event.target.value); setMismatch(false); }} /></Field>
          {form.error && <p className="inline-error" role="alert">{form.error}</p>}
          <button className="auth-submit" disabled={form.busy}><span>{form.busy ? "Зачекайте" : "Зберегти пароль"}</span><Forward /></button>
          <p className="auth-switch">Посилання не діє? <PageLink view="account" className="auth-link">Запросити нове</PageLink></p>
        </>}
        {state === "done" && <><header><h1>Пароль змінено</h1><p role="status">Увійдіть із новим паролем.</p></header>{account("Увійти до акаунта", "auth-submit")}</>}
        {state === "missing" && <><header><h1>Потрібне нове посилання</h1><p>Відкрийте посилання з листа повністю або запросіть нове: «Забули пароль?» на сторінці входу.</p></header>{account("До входу", "auth-submit")}</>}
      </form>
    </AuthLayout>
  );
}

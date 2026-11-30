import { useState } from "react";
import { useSession } from "../../entities/session";
import { api, ApiError, demoAccounts } from "../../shared/api";
import { openPage } from "../../shared/lib";
import { Field, onSubmit, PageLink, useSubmit } from "../../shared/ui";
import { AuthLayout, Back, Forward, Mark, PasswordInput, Steps } from "./layout";
import type { Scene } from "./layout";

type Mode = "login" | "register" | "forgot" | "code";
const scenes: Record<Mode, Scene> = {
  login: { first: "Ваші хвилини", second: "на вас чекають.", text: "Поверніться до збережених історій і продовжуйте з того місця, де зупинилися.", badge: "Особиста бібліотека", note: "Збережене та історія читання", seed: 4821 },
  register: { first: "Зберіть полицю", second: "під свій час.", text: "Зберігайте статті, стежте за авторами й темами та ставте запитання в коментарях.", badge: "Безкоштовно", note: "Потрібні лише ім'я та пошта", seed: 9127 },
  code: { first: "Ще один крок.", second: "Лише для вас.", text: "Код змінюється кожні 30 секунд, тому самого пароля для входу недостатньо.", badge: "Двофакторний вхід", note: "Код із застосунку або резервний", seed: 6310 },
  forgot: { first: "Поверніть доступ.", second: "Полиця на місці.", text: "Збережені статті, стеження й коментарі нікуди не зникнуть.", badge: "Захищене відновлення", note: "Посилання діє 30 хвилин", seed: 2744 },
};
export function AccountPage({ reason, stay = false, next }: { reason?: string; stay?: boolean; next?: string | null }) {
  const { user, sign, verify } = useSession();
  const [mode, setMode] = useState<Mode>("login");
  const [values, setValues] = useState({ email: "", password: "", display_name: "", code: "" });
  const [challenge, setChallenge] = useState("");
  const [sent, setSent] = useState(false);
  const form = useSubmit();
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) => setValues({ ...values, [key]: event.target.value });
  const change = (value: Mode) => {
    setMode(value);
    setSent(false);
    setValues({ ...values, password: "", code: "" });
  };
  const submit = () => void form.run(async () => {
    if (mode === "forgot") {
      await api.write("/auth/forgot", "POST", { email: values.email });
      setSent(true);
      return;
    }
    if (mode === "code") {
      try {
        await verify(challenge, values.code);
      } catch (error) {
        if (error instanceof ApiError && error.status === 410) change("login");
        throw error;
      }
    } else {
      const { email, password, display_name } = values;
      const next = await sign(mode, mode === "login" ? { email, password } : { email, password, display_name });
      if (next) {
        setChallenge(next);
        change("code");
        return;
      }
    }
    if (stay) return;
    if (next?.startsWith("article:")) openPage("article", { slug: next.slice(8) });
    else openPage("home");
  });
  if (user && !stay) return <section className="page-head"><h1>{user.display_name}</h1><p>{user.email}</p><div className="actions"><PageLink view="me" className="button primary">До бібліотеки</PageLink></div></section>;
  const scene = scenes[mode], registering = mode === "register", recovering = mode === "forgot", coding = mode === "code";
  const title = coding ? "Код входу" : registering ? "Почнімо" : recovering ? (sent ? "Перевірте пошту" : "Забули пароль?") : "З поверненням";
  const lead = coding ? "Введіть 6 цифр із застосунку або один із резервних кодів." : registering ? "Створіть акаунт читача за хвилину." : recovering ? (sent ? `Якщо акаунт ${values.email} існує, лист із посиланням уже надіслано.` : "Вкажіть пошту акаунта. Надішлемо посилання для нового пароля.") : reason ?? "Увійдіть, щоб відкрити свою бібліотеку.";
  return (
    <AuthLayout scene={scene}>
          <form key={mode} className="auth-form" onSubmit={onSubmit(submit)}>
            {recovering && <Steps step={sent ? 2 : 1} back={<button type="button" className="auth-back" onClick={() => change("login")}><Back /> До входу</button>} />}
            <PageLink view="home" className="auth-logo"><Mark /> Контур</PageLink>
            <header><h1>{title}</h1><p role={sent ? "status" : undefined}>{lead}</p></header>
            {registering && <Field label="Повне ім'я" error={form.fields.display_name}><input required minLength={2} maxLength={80} autoComplete="name" placeholder="Як до вас звертатися" value={values.display_name} onChange={set("display_name")} /></Field>}
            {coding && <Field label="Код" error={form.fields.code}><input key="code" required autoFocus autoComplete="one-time-code" maxLength={40} value={values.code} onChange={set("code")} /></Field>}
            {!sent && !coding && <Field label="Електронна пошта" error={form.fields.email}><input type="email" required maxLength={100} autoComplete="email" placeholder="name@example.com" value={values.email} onChange={set("email")} /></Field>}
            {!recovering && !coding && <Field label="Пароль" error={form.fields.password}><PasswordInput required minLength={registering ? 10 : 1} autoComplete={registering ? "new-password" : "current-password"} placeholder={registering ? "Щонайменше 10 символів" : "Ваш пароль"} value={values.password} onChange={set("password")} /></Field>}
            {mode === "login" && <p className="auth-forgot">Забули пароль? <button type="button" onClick={() => change("forgot")}>Відновити</button></p>}
            {registering && <label className="auth-terms"><input type="checkbox" required /><span>Погоджуюся з <PageLink view="rules">правилами спільноти</PageLink> та <PageLink view="privacy">політикою конфіденційності</PageLink></span></label>}
            {form.error && <p className="inline-error" role="alert">{form.error}</p>}
            <button className="auth-submit" disabled={form.busy}><span>{form.busy ? "Зачекайте" : coding ? "Підтвердити" : registering ? "Створити акаунт" : recovering ? (sent ? "Надіслати ще раз" : "Надіслати посилання") : "Увійти до акаунта"}</span><Forward /></button>
            {recovering ? <div className="auth-note"><b>Ваша приватність</b><p>Відповідь однакова для будь-якої пошти, тому ніхто не дізнається, чи є у вас акаунт.</p></div> : coding ? <p className="auth-switch"><button type="button" onClick={() => change("login")}>Повернутися до входу</button></p> : <p className="auth-switch">{registering ? "Уже є акаунт?" : "Ще немає акаунта?"} <button type="button" onClick={() => change(registering ? "login" : "register")}>{registering ? "Увійти" : "Створити акаунт"}</button></p>}
            {import.meta.env.VITE_DEMO && mode === "login" && <details className="auth-note auth-demo" open><summary>Демоакаунти для перевірки</summary><p>Лише навчальні дані. Натисніть акаунт, щоб підставити пошту й пароль.</p><dl>{demoAccounts.map((account) => <div key={account.email}><dt>{account.label}</dt><dd><button type="button" onClick={() => setValues({ ...values, email: account.email, password: account.password })}>{account.email}<code>{account.password}</code></button></dd></div>)}</dl></details>}
          </form>
    </AuthLayout>
  );
}

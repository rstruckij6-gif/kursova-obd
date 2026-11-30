import { useState } from "react";
import { useSession } from "../../entities/session";
import type { User } from "../../entities/session";
import { useConfirmAccess } from "../../features/confirm-access";
import { api } from "../../shared/api";
import type { Resource } from "../../shared/api";
import { longDate } from "../../shared/lib";
import { Confirm, Load, useNotify, useSubmit } from "../../shared/ui";
import { Section } from "./model";
import type { Overview } from "./model";

type Settings = Overview["notifications"];
const options: { key: keyof Settings; label: string; text: string }[] = [
  { key: "new_device", label: "Вхід із нового пристрою", text: "Лист, коли в акаунт входять із незнайомого браузера" },
  { key: "replies", label: "Відповіді на коментарі", text: "Лист, коли хтось відповідає вам під матеріалом" },
];
export function Notices({ overview }: { overview: Resource<Overview> }) {
  const form = useSubmit();
  const notify = useNotify();
  const save = (value: Settings) => void form.run(async () => {
    await api.write("/account/notifications", "PATCH", value);
    notify("Сповіщення оновлено");
  });
  return (
    <>
      <h1>Сповіщення</h1>
      <Section title="Листи" text="Про зміну пароля, пошти та двофакторного входу повідомляємо завжди.">
        <Load resource={overview}>{({ notifications }) => <div className="option-list">{options.map((item) => <label key={item.key}><span><b>{item.label}</b><small>{item.text}</small></span><input type="checkbox" checked={notifications[item.key]} disabled={form.busy} onChange={(event) => save({ ...notifications, [item.key]: event.target.checked })} /></label>)}</div>}</Load>
        {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      </Section>
    </>
  );
}
export function Data({ user }: { user: User }) {
  const { refresh } = useSession();
  const [removing, setRemoving] = useState(false);
  const form = useSubmit();
  const notify = useNotify();
  const { confirmed, dialog } = useConfirmAccess();
  const download = () => void form.run(async () => {
    const content = await confirmed(() => api.get<unknown>("/account/export"));
    const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "kontur-account.json";
    link.click();
    URL.revokeObjectURL(url);
  });
  const remove = async () => {
    setRemoving(false);
    await form.run(async () => {
      await confirmed(() => api.write("/account/deletion", "POST", {}));
      await refresh();
      notify("Видалення заплановано");
    });
  };
  return (
    <>
      <h1>Дані та видалення</h1>
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      <Section title="Копія даних" text="Профіль, сеанси, журнал безпеки, коментарі, збережене, історія та стеження в одному файлі JSON.">
        <div className="actions"><button className="button" disabled={form.busy} onClick={download}>Завантажити</button></div>
      </Section>
      <Section title="Видалення акаунта" text="Через 14 днів профіль, пошту й бібліотеку буде стерто. Коментарі залишаться без вашого імені, щоб не зруйнувати розмови.">
        {user.deletion_at ? <p className="notice">Скасувати можна вгорі сторінки. Дата: {longDate(user.deletion_at)}</p> : <div className="actions"><button className="button danger" disabled={form.busy} onClick={() => setRemoving(true)}>Видалити акаунт</button></div>}
      </Section>
      {removing && <Confirm title="Видалити акаунт?" text="Інші сеанси закриються одразу. Протягом 14 днів ви зможете увійти й скасувати видалення." action="Запланувати видалення" onConfirm={remove} onClose={() => setRemoving(false)} />}
      {dialog}
    </>
  );
}

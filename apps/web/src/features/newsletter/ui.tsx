import { useState } from "react";
import { api } from "../../shared/api";
import { onSubmit, useSubmit } from "../../shared/ui";

export function Newsletter() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const form = useSubmit();
  const submit = () => void form.run(async () => {
    await api.write("/newsletter", "POST", { email });
    setSent(true);
  });
  return (
    <section className="newsletter" aria-labelledby="newsletter-title">
      <div><h2 id="newsletter-title">Недільний лист</h2><p>Один лист на тиждень: головні матеріали, розбір графіка й порада редакції.</p></div>
      {sent ? <p role="status" className="newsletter-done">Надіслали лист для підтвердження. Перевірте пошту.</p> : <form onSubmit={onSubmit(submit)}><input type="email" required maxLength={100} autoComplete="email" aria-label="Пошта для листа" placeholder="Ваша пошта" value={email} onChange={(event) => setEmail(event.target.value)} /><button className="button primary" disabled={form.busy}>Підписатися</button>{form.error && <small role="alert">{form.error}</small>}</form>}
    </section>
  );
}

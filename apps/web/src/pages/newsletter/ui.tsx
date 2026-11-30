import { useState } from "react";
import { api } from "../../shared/api";
import { useLocationParams } from "../../shared/lib";
import { PageLink, useSubmit } from "../../shared/ui";

export function NewsletterPage() {
  const params = useLocationParams(), token = params.get("token") ?? "", stop = params.get("stop") === "1";
  const [done, setDone] = useState(false);
  const form = useSubmit();
  return (
    <section className="page-head compact"><h1>{stop ? "Відписатися" : "Підписка"}</h1>
      {done ? <><p role="status">{stop ? "Ви більше не отримуватимете листів." : "Підписку підтверджено. До зустрічі в неділю."}</p><PageLink view="home" className="button">На головну</PageLink></> : <><p>{stop ? "Підтвердьте, що більше не хочете отримувати недільний лист." : "Залишився один крок: підтвердьте підписку."}</p>{form.error && <p className="inline-error" role="alert">{form.error}</p>}<div className="actions"><button className="button primary" disabled={form.busy || !token} onClick={() => void form.run(async () => { await api.write("/newsletter/token", "POST", { token, stop }); setDone(true); })}>{stop ? "Відписатися" : "Підтвердити"}</button></div></>}
    </section>
  );
}

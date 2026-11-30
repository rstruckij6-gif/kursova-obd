import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { useSession } from "../../entities/session";
import { api, ApiError } from "../../shared/api";
import { Field, Modal, onSubmit, useSubmit } from "../../shared/ui";

type Pending = { retry: () => Promise<void>; cancel: () => void };

function ConfirmAccess({ pending, onClose }: { pending: Pending; onClose: () => void }) {
  const { user } = useSession();
  const [password, setPassword] = useState("");
  const form = useSubmit();
  const submit = () => void form.run(async () => {
    await api.write("/account/confirm", "POST", { password });
    onClose();
    await pending.retry();
  });
  return (
    <Modal title="Підтвердьте, що це ви" onClose={() => { pending.cancel(); onClose(); }}>
      <p>Дія змінює захист акаунта, тому потрібен ваш пароль. Наступні 10 хвилин ми не питатимемо.</p>
      <form onSubmit={onSubmit(submit)}>
        <Field label="Пароль" error={form.fields.password ?? form.error}><input type="password" required autoFocus autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
        <input hidden type="email" autoComplete="username" value={user?.email ?? ""} readOnly />
        <div className="actions"><button className="button primary" disabled={form.busy}>Підтвердити</button></div>
      </form>
    </Modal>
  );
}
export function useConfirmAccess(): { confirmed: <T>(work: () => Promise<T>) => Promise<T>; dialog: ReactNode } {
  const [pending, setPending] = useState<Pending | null>(null);
  const confirmed = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 428) throw error;
      return new Promise<T>((resolve, reject) => {
        setPending({
          retry: () => work().then(resolve, reject),
          cancel: () => reject(new Error("Дію скасовано")),
        });
      });
    }
  }, []);
  return { confirmed, dialog: pending && <ConfirmAccess pending={pending} onClose={() => setPending(null)} /> };
}

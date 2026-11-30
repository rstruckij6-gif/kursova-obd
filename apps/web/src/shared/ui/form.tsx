import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode, SubmitEvent } from "react";
import { ApiError } from "../api";

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const described = Boolean(error || hint);
  useEffect(() => {
    const control = ref.current?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select");
    if (!control) return;
    if (described) control.setAttribute("aria-describedby", id);
    else control.removeAttribute("aria-describedby");
    if (!error) {
      control.removeAttribute("aria-invalid");
      return;
    }
    control.setAttribute("aria-invalid", "true");
    const typing = document.activeElement?.closest("input, textarea, select, [contenteditable=true]");
    if (!typing && control.form?.querySelector('[aria-invalid="true"]') === control) control.focus();
  }, [described, error, id]);
  return <div ref={ref} className={error ? "field invalid" : "field"}><label><span>{label}</span>{children}</label>{error ? <small id={id} role="alert">{error}</small> : hint && <small id={id}>{hint}</small>}</div>;
}
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const lock = useRef(false);
  const run = async (work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setFields({});
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не вдалося виконати дію");
      setFields(reason instanceof ApiError ? reason.fields : {});
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, error, fields, run };
}
export const onSubmit = (work: () => void) => (event: SubmitEvent<HTMLFormElement>) => {
  event.preventDefault();
  work();
};
export function Modal({ title, onClose, children, className = "" }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    const previous = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("input, textarea, select")?.focus();
    return () => {
      dialog.close();
      window.setTimeout(() => {
        const lost = document.activeElement === document.body || document.activeElement === null;
        if (lost && previous instanceof HTMLElement && previous.isConnected) previous.focus();
      });
    };
  }, []);
  return (
    <dialog ref={ref} className={`modal ${className}`} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal-body">
        <header><h2 id={titleId}>{title}</h2><button type="button" className="close" aria-label="Закрити" onClick={onClose}>×</button></header>
        {children}
      </div>
    </dialog>
  );
}
export function Confirm({ title, text, action, onConfirm, onClose }: { title: string; text: string; action: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const form = useSubmit();
  return (
    <Modal title={title} onClose={onClose}>
      <p>{text}</p>
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      <div className="actions"><button className="button danger" disabled={form.busy} aria-busy={form.busy} onClick={() => void form.run(onConfirm)}>{action}</button><button className="button" onClick={onClose}>Скасувати</button></div>
    </Modal>
  );
}

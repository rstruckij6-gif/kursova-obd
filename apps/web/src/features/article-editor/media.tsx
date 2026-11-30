import { useState } from "react";
import type { Media } from "../../entities/article";
import { api, useResource } from "../../shared/api";
import { Load, Modal, useSubmit } from "../../shared/ui";

export function MediaPicker({ onPick, onClose }: { onPick: (item: Media) => void; onClose: () => void }) {
  const resource = useResource<Media[]>("/manage/media");
  const [alt, setAlt] = useState("");
  const form = useSubmit();
  const upload = (file: File | undefined) => {
    if (!file) return;
    void form.run(async () => {
      const item = await api.upload<Media>("/manage/media", file);
      onPick(await api.write<Media>(`/manage/media/${item.id}`, "PATCH", { alt: alt || item.alt, credit: "" }));
    });
  };
  return (
    <Modal title="Зображення" className="media-modal" onClose={onClose}>
      <div className="media-upload"><input aria-label="Опис зображення" placeholder="Що на зображенні" maxLength={200} value={alt} onChange={(event) => setAlt(event.target.value)} /><label className="button primary">{form.busy ? "Завантаження" : "Завантажити файл"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={form.busy} onChange={(event) => upload(event.target.files?.[0])} /></label></div>
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
      <Load resource={resource}>{(items) => <div className="media-grid">{items.map((item) => <button key={item.id} type="button" onClick={() => onPick(item)}><img src={`/media/${item.key}-480.webp`} alt={item.alt} loading="lazy" /></button>)}</div>}</Load>
    </Modal>
  );
}

import Image from "@tiptap/extension-image";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { MediaPicker } from "./media";
import { fromDocument, toDocument } from "./document";

const hints: Record<string, string> = { Жирний: "Ctrl+B", Курсив: "Ctrl+I" };
export function BodyEditor({ value, editable, onChange }: { value: string; editable: boolean; onChange: (value: string) => void }) {
  const [picker, setPicker] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [linkError, setLinkError] = useState(false);
  const [focused, setFocused] = useState(0);
  const errorId = useId();
  const toolbar = useRef<HTMLDivElement>(null);
  const editor = useEditor({
    injectCSS: false,
    editable,
    content: toDocument(value),
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, codeBlock: false, code: false, strike: false, underline: false, horizontalRule: false, link: { openOnClick: false, protocols: ["https", "http", "mailto"] } }), Image],
    editorProps: { attributes: { class: "prose", "aria-label": "Текст статті", role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor: current }) => onChange(fromDocument(current.getJSON())),
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({ bold: current.isActive("bold"), italic: current.isActive("italic"), h2: current.isActive("heading", { level: 2 }), h3: current.isActive("heading", { level: 3 }), quote: current.isActive("blockquote"), bullet: current.isActive("bulletList"), ordered: current.isActive("orderedList"), link: current.isActive("link") }),
  });
  const chain = () => editor.chain().focus();
  const tools: [string, boolean, () => void][] = [
    ["Жирний", state.bold, () => chain().toggleBold().run()],
    ["Курсив", state.italic, () => chain().toggleItalic().run()],
    ["Підзаголовок", state.h2, () => chain().toggleHeading({ level: 2 }).run()],
    ["Менший", state.h3, () => chain().toggleHeading({ level: 3 }).run()],
    ["Цитата", state.quote, () => chain().toggleBlockquote().run()],
    ["Список", state.bullet, () => chain().toggleBulletList().run()],
    ["Нумерація", state.ordered, () => chain().toggleOrderedList().run()],
    ["Посилання", state.link, () => (state.link ? chain().unsetLink().run() : setLink("https://"))],
    ["Зображення", false, () => setPicker(true)],
  ];
  const move = (event: KeyboardEvent) => {
    const last = tools.length - 1;
    let next: number;
    if (event.key === "ArrowRight") next = focused === last ? 0 : focused + 1;
    else if (event.key === "ArrowLeft") next = focused === 0 ? last : focused - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    setFocused(next);
    toolbar.current?.querySelectorAll("button")[next]?.focus();
  };
  const closeLink = () => {
    setLink(null);
    setLinkError(false);
    editor.commands.focus();
  };
  const addLink = () => {
    if (link === null || !/^https?:\/\/\S+\.\S+/.test(link)) {
      setLinkError(true);
      return;
    }
    chain().setLink({ href: link }).run();
    closeLink();
  };
  return (
    <div className="rich">
      {editable && <div ref={toolbar} onKeyDown={move} className="rich-tools" role="toolbar" aria-label="Форматування">{tools.map(([label, active, run], index) => <button key={label} type="button" tabIndex={index === focused ? 0 : -1} title={hints[label]} aria-pressed={label === "Зображення" ? undefined : active} onFocus={() => setFocused(index)} onClick={run}>{label}</button>)}</div>}
      {link !== null && <div className="rich-link"><input type="url" autoFocus aria-label="Адреса посилання" aria-invalid={linkError} aria-describedby={linkError ? errorId : undefined} value={link} onChange={(event) => { setLink(event.target.value); setLinkError(false); }} onKeyDown={(event) => { if (event.key === "Enter") addLink(); else if (event.key === "Escape") closeLink(); else return; event.preventDefault(); }} /><button type="button" className="button" onClick={addLink}>Додати</button><button type="button" className="button" onClick={closeLink}>Скасувати</button>{linkError && <small id={errorId} role="alert">Введіть повну адресу, наприклад https://example.com</small>}</div>}
      <EditorContent editor={editor} />
      {picker && <MediaPicker onClose={() => setPicker(false)} onPick={(item) => { chain().setImage({ src: `/media/${item.key}-1600.webp`, alt: item.alt }).run(); setPicker(false); }} />}
    </div>
  );
}

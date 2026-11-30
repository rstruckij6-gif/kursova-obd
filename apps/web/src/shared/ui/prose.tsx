import type { ReactNode } from "react";
import { parseMarkup } from "../lib";
import type { Inline } from "../lib";

const headingId = (index: number) => `part-${index}`;
const plain = (items: Inline[]) => items.map((item) => item.text).join("");
export const headingsOf = (body: string) => parseMarkup(body).flatMap((block, index) => (block.type === "heading" && block.level === 2 ? [{ id: headingId(index), title: plain(block.content) }] : []));
const text = (items: Inline[]): ReactNode => items.map((item, index) => {
  if (item.href) return <a key={index} href={item.href} rel="noopener noreferrer" target={item.href.startsWith("http") ? "_blank" : undefined}>{item.text}</a>;
  if (item.bold) return <strong key={index}>{item.text}</strong>;
  return item.italic ? <em key={index}>{item.text}</em> : item.text;
});
export function Prose({ body }: { body: string }) {
  return <div className="prose">{parseMarkup(body).map((block, index): ReactNode => {
    if (block.type === "image") return <figure key={index}><img src={block.src} alt={block.alt} loading="lazy" decoding="async" />{block.alt && <figcaption>{block.alt}</figcaption>}</figure>;
    if (block.type === "heading") return block.level === 2 ? <h2 key={index} id={headingId(index)}>{text(block.content)}</h2> : <h3 key={index}>{text(block.content)}</h3>;
    if (block.type === "quote") return <blockquote key={index}>{text(block.content)}</blockquote>;
    if (block.type === "list") {
      const items = block.items.map((item, number) => <li key={number}>{text(item)}</li>);
      return block.ordered ? <ol key={index}>{items}</ol> : <ul key={index}>{items}</ul>;
    }
    return <p key={index}>{text(block.content)}</p>;
  })}</div>;
}

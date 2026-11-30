import type { JSONContent } from "@tiptap/react";
import { parseMarkup, printMarkup } from "../../shared/lib";
import type { Block, Inline } from "../../shared/lib";

const textNodes = (items: Inline[]): JSONContent[] => items.map((item) => ({
  type: "text",
  text: item.text,
  marks: [...(item.bold ? [{ type: "bold" }] : []), ...(item.italic ? [{ type: "italic" }] : []), ...(item.href ? [{ type: "link", attrs: { href: item.href } }] : [])],
}));
const paragraph = (items: Inline[]): JSONContent => ({ type: "paragraph", content: textNodes(items) });
export function toDocument(body: string): JSONContent {
  const content = parseMarkup(body).map((block): JSONContent => {
    if (block.type === "image") return { type: "image", attrs: { src: block.src, alt: block.alt } };
    if (block.type === "heading") return { type: "heading", attrs: { level: block.level }, content: textNodes(block.content) };
    if (block.type === "quote") return { type: "blockquote", content: [paragraph(block.content)] };
    if (block.type === "list") return { type: block.ordered ? "orderedList" : "bulletList", content: block.items.map((item) => ({ type: "listItem", content: [paragraph(item)] })) };
    return paragraph(block.content);
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}
const inlineOf = (node: JSONContent): Inline[] => (node.content ?? []).flatMap((child): Inline[] => {
  if (child.type !== "text" || !child.text) return child.type === "hardBreak" ? [{ text: " " }] : inlineOf(child);
  const link = child.marks?.find((mark) => mark.type === "link");
  const href: unknown = link?.attrs?.href;
  return [{ text: child.text, bold: child.marks?.some((mark) => mark.type === "bold"), italic: child.marks?.some((mark) => mark.type === "italic"), href: typeof href === "string" ? href : undefined }];
});
export function fromDocument(document: JSONContent): string {
  return printMarkup((document.content ?? []).flatMap((node): Block[] => {
    if (node.type === "image") return [{ type: "image", src: String(node.attrs?.src ?? ""), alt: String(node.attrs?.alt ?? "") }];
    if (node.type === "heading") return [{ type: "heading", level: node.attrs?.level === 3 ? 3 : 2, content: inlineOf(node) }];
    if (node.type === "blockquote") return [{ type: "quote", content: inlineOf(node) }];
    if (node.type === "bulletList" || node.type === "orderedList") return [{ type: "list", ordered: node.type === "orderedList", items: (node.content ?? []).map(inlineOf) }];
    return [{ type: "paragraph", content: inlineOf(node) }];
  }));
}

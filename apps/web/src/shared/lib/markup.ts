export interface Inline { text: string; bold?: boolean; italic?: boolean; href?: string }
export type Block =
  | { type: "heading"; level: 2 | 3; content: Inline[] }
  | { type: "paragraph" | "quote"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "image"; src: string; alt: string };

const token = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(((?:https?:\/\/|\/|mailto:)[^)\s]+)\)/g;
export function parseInline(source: string): Inline[] {
  const result: Inline[] = [];
  let last = 0;
  for (const match of source.matchAll(token)) {
    if (match.index > last) result.push({ text: source.slice(last, match.index) });
    if (match[1]) result.push({ text: match[1], bold: true });
    else if (match[2]) result.push({ text: match[2], italic: true });
    else if (match[3] && match[4]) result.push({ text: match[3], href: match[4] });
    last = match.index + match[0].length;
  }
  if (last < source.length) result.push({ text: source.slice(last) });
  return result;
}
export function parseMarkup(source: string): Block[] {
  return source.replaceAll("\r\n", "\n").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean).map((block): Block => {
    const image = /^!\[([^\]]*)\]\((\/media\/[a-z0-9.-]+)\)$/.exec(block);
    if (image?.[2]) return { type: "image", alt: image[1] ?? "", src: image[2] };
    if (block.startsWith("### ")) return { type: "heading", level: 3, content: parseInline(block.slice(4)) };
    if (block.startsWith("## ")) return { type: "heading", level: 2, content: parseInline(block.slice(3)) };
    if (block.startsWith("> ")) return { type: "quote", content: parseInline(block.slice(2)) };
    if (/^(- |\d+\. )/.test(block)) return { type: "list", ordered: !block.startsWith("- "), items: block.split("\n").map((line) => parseInline(line.replace(/^(- |\d+\. )/, ""))) };
    return { type: "paragraph", content: parseInline(block.replaceAll("\n", " ")) };
  });
}
const inline = (items: Inline[]) => items.map((item) => {
  const text = item.text.replaceAll("*", "");
  return item.href ? `[${text}](${item.href})` : item.bold ? `**${text}**` : item.italic ? `*${text}*` : text;
}).join("");
export function printMarkup(blocks: Block[]) {
  return blocks.map((block) => {
    if (block.type === "image") return `![${block.alt}](${block.src})`;
    if (block.type === "list") return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : "-"} ${inline(item)}`).join("\n");
    return `${block.type === "heading" ? `${"#".repeat(block.level)} ` : block.type === "quote" ? "> " : ""}${inline(block.content)}`;
  }).filter((block) => block.trim()).join("\n\n");
}

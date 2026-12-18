"use client";

import { memo, type ReactNode } from "react";
import { CodeBlock } from "@/components/code-block";
import { cx } from "@/lib/cx";

/**
 * Markdown renderer shared by chat, agent and research views.
 * Supports headings, paragraphs, lists (nested by indent), blockquotes, rules, tables,
 * fenced code (including an unfinished fence while streaming), inline code, emphasis,
 * links, bare URLs and numbered citations. Raw HTML is never rendered.
 */

type Block =
  | { k: "code"; lang: string; code: string; open: boolean }
  | { k: "h"; level: number; text: string }
  | { k: "hr" }
  | { k: "quote"; lines: string[] }
  | { k: "table"; head: string[]; rows: string[][]; align: ("left" | "center" | "right" | null)[] }
  | { k: "list"; items: ListItem[]; ordered: boolean; start: number }
  | { k: "p"; lines: string[] };

type ListItem = { text: string; children: ListItem[]; ordered: boolean; task?: boolean | null };

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const LIST = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

function parseList(lines: string[]): ListItem[] {
  const root: ListItem[] = [];
  const stack: { indent: number; items: ListItem[] }[] = [{ indent: -1, items: root }];
  for (const raw of lines) {
    const m = raw.match(LIST);
    if (!m) {
      // continuation line: append to the last item at the deepest level
      const top = stack[stack.length - 1].items;
      const last = top[top.length - 1];
      if (last) last.text += "\n" + raw.trim();
      continue;
    }
    const indent = m[1].replace(/\t/g, "  ").length;
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parentItems = stack[stack.length - 1].items;
    let text = m[3];
    let task: boolean | null = null;
    const t = text.match(/^\[([ xX])\]\s+(.*)$/);
    if (t) { task = t[1] !== " "; text = t[2]; }
    const item: ListItem = { text, children: [], ordered: /\d/.test(m[2]), task };
    if (stack.length > 1 && indent > stack[stack.length - 1].indent && parentItems !== root) {
      parentItems.push(item);
    } else {
      parentItems.push(item);
    }
    stack.push({ indent, items: item.children });
  }
  return root;
}

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    const f = line.match(FENCE);
    if (f) {
      const fence = f[1];
      const body: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        if (lines[i].trim().startsWith(fence[0].repeat(3)) && lines[i].trim().replace(/[`~]/g, "") === "") { closed = true; i++; break; }
        body.push(lines[i]);
        i++;
      }
      blocks.push({ k: "code", lang: f[2] || "", code: body.join("\n"), open: !closed });
      continue;
    }

    if (!line.trim()) { i++; continue; }

    const h = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (h) { blocks.push({ k: "h", level: h[1].length, text: h[2] }); i++; continue; }

    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { blocks.push({ k: "hr" }); i++; continue; }

    if (/^\s{0,3}>/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) { q.push(lines[i].replace(/^\s{0,3}>\s?/, "")); i++; }
      blocks.push({ k: "quote", lines: q });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1]).map((c) =>
        c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null,
      );
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { rows.push(splitRow(lines[i])); i++; }
      blocks.push({ k: "table", head, rows, align });
      continue;
    }

    if (LIST.test(line)) {
      const chunk: string[] = [];
      const ordered = /^\s*\d/.test(line);
      const start = ordered ? parseInt(line.trim(), 10) || 1 : 1;
      while (i < lines.length) {
        const l = lines[i];
        if (LIST.test(l)) { chunk.push(l); i++; continue; }
        if (l.trim() && /^\s{2,}/.test(l)) { chunk.push(l); i++; continue; }
        if (!l.trim() && i + 1 < lines.length && LIST.test(lines[i + 1])) { i++; continue; }
        break;
      }
      blocks.push({ k: "list", items: parseList(chunk), ordered, start });
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length && lines[i].trim() &&
      !FENCE.test(lines[i]) && !/^\s{0,3}#{1,6}\s/.test(lines[i]) && !/^\s{0,3}>/.test(lines[i]) &&
      !(para.length > 0 && LIST.test(lines[i])) && !/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    if (para.length === 0) { para.push(lines[i]); i++; }
    blocks.push({ k: "p", lines: para });
  }
  return blocks;
}

const SAFE_URL = /^(https?:|mailto:|\/|#)/i;
const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])|!?\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|\[(\d{1,2})\]/g;

function inline(text: string, sources?: string[], keyBase = ""): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  INLINE.lastIndex = 0;
  const re = new RegExp(INLINE.source, "g");
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${keyBase}${m.index}`;
    if (m[1]) out.push(<code key={k} className="inline">{m[2]}</code>);
    else if (m[3] || m[4]) out.push(<strong key={k}>{inline(m[3] || m[4], sources, k + "b")}</strong>);
    else if (m[5]) out.push(<del key={k}>{inline(m[5], sources, k + "s")}</del>);
    else if (m[6] || m[7]) out.push(<em key={k}>{inline(m[6] || m[7], sources, k + "i")}</em>);
    else if (m[8] && m[9]) {
      const label = m[8];
      const href = m[9];
      if (/^\d{1,2}$/.test(label) && SAFE_URL.test(href)) {
        out.push(<a key={k} className="cite" href={href} target="_blank" rel="noopener noreferrer">{label}</a>);
      } else if (SAFE_URL.test(href)) {
        out.push(
          <a key={k} href={href} target={href.startsWith("/") || href.startsWith("#") ? undefined : "_blank"} rel="noopener noreferrer">
            {inline(label, sources, k + "l")}
          </a>,
        );
      } else out.push(label);
    } else if (m[10]) {
      out.push(<a key={k} href={m[10]} target="_blank" rel="noopener noreferrer">{m[10]}</a>);
    } else if (m[11]) {
      const n = parseInt(m[11], 10);
      const url = sources?.[n - 1];
      out.push(
        url ? (
          <a key={k} className="cite" href={url} target="_blank" rel="noopener noreferrer" title={url}>{n}</a>
        ) : (
          <span key={k} className="cite">{n}</span>
        ),
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function lines(ls: string[], sources?: string[], key = ""): ReactNode[] {
  const out: ReactNode[] = [];
  ls.forEach((l, i) => {
    if (i > 0) out.push(<br key={`${key}br${i}`} />);
    out.push(...inline(l.replace(/\s+$/, ""), sources, `${key}${i}-`));
  });
  return out;
}

function List({ items, ordered, start, sources, k }: { items: ListItem[]; ordered: boolean; start?: number; sources?: string[]; k: string }) {
  const Tag = ordered ? "ol" : "ul";
  const isTask = items.some((it) => it.task !== null && it.task !== undefined);
  return (
    <Tag start={ordered && start && start !== 1 ? start : undefined} className={cx(isTask && "!list-none !pl-1")}>
      {items.map((it, i) => (
        <li key={i}>
          {it.task !== null && it.task !== undefined && (
            <input type="checkbox" checked={it.task} readOnly className="mr-2 translate-y-[1px] accent-[var(--primary)]" aria-label={it.task ? "Done" : "Not done"} />
          )}
          {lines(it.text.split("\n"), sources, `${k}${i}`)}
          {it.children.length > 0 && (
            <List items={it.children} ordered={it.children[0].ordered} sources={sources} k={`${k}${i}c`} />
          )}
        </li>
      ))}
    </Tag>
  );
}

export const Markdown = memo(function Markdown({
  text,
  sources,
  streaming,
  className,
}: {
  text: string;
  sources?: string[];
  streaming?: boolean;
  className?: string;
}) {
  const blocks = parseMarkdown(text);
  return (
    <div className={cx("md", className)}>
      {blocks.map((b, i) => {
        const key = `b${i}`;
        switch (b.k) {
          case "code":
            return <CodeBlock key={key} code={b.code} lang={b.lang} streaming={streaming && b.open} />;
          case "h": {
            const Tag = (`h${Math.min(b.level + 1, 4)}`) as "h2" | "h3" | "h4";
            return <Tag key={key}>{inline(b.text, sources, key)}</Tag>;
          }
          case "hr":
            return <hr key={key} />;
          case "quote":
            return <blockquote key={key}>{lines(b.lines, sources, key)}</blockquote>;
          case "table":
            return (
              <div key={key} className="md-table-wrap">
                <table>
                  <thead>
                    <tr>{b.head.map((c, j) => <th key={j} style={{ textAlign: b.align[j] ?? undefined }}>{inline(c, sources, `${key}h${j}`)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, ri) => (
                      <tr key={ri}>
                        {b.head.map((_, j) => <td key={j} style={{ textAlign: b.align[j] ?? undefined }}>{inline(r[j] ?? "", sources, `${key}r${ri}${j}`)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "list":
            return <List key={key} items={b.items} ordered={b.ordered} start={b.start} sources={sources} k={key} />;
          case "p":
            return <p key={key}>{lines(b.lines, sources, key)}</p>;
        }
      })}
    </div>
  );
});

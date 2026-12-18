"use client";

import { useMemo, useState, type ReactNode } from "react";
import { tokenize, type Token } from "@/lib/highlight";
import { copyToClipboard } from "@/lib/clipboard";
import { cx } from "@/lib/cx";
import { Icon } from "@/components/icon";

const LANG_LABEL: Record<string, string> = {
  js: "JavaScript", javascript: "JavaScript", jsx: "JSX", ts: "TypeScript", typescript: "TypeScript", tsx: "TSX",
  py: "Python", python: "Python", sh: "Shell", bash: "Bash", shell: "Shell", zsh: "Zsh", json: "JSON", go: "Go",
  rust: "Rust", rs: "Rust", java: "Java", c: "C", cpp: "C++", cs: "C#", sql: "SQL", yaml: "YAML", yml: "YAML",
  css: "CSS", html: "HTML", diff: "Diff", md: "Markdown", markdown: "Markdown", curl: "cURL", node: "Node.js",
  text: "Text", txt: "Text", dockerfile: "Dockerfile", toml: "TOML", ini: "INI",
};

export function langLabel(lang: string) {
  const k = lang.trim().toLowerCase();
  return LANG_LABEL[k] ?? (k ? k[0].toUpperCase() + k.slice(1) : "Code");
}

function splitLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const tok of tokens) {
    const parts = tok.v.split("\n");
    parts.forEach((p, i) => {
      if (i > 0) lines.push([]);
      if (p) lines[lines.length - 1].push({ t: tok.t, v: p });
    });
  }
  return lines;
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        copyToClipboard(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
      className={cx(
        "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors",
        copied ? "text-success" : "text-fg-3 hover:bg-surface-3 hover:text-fg",
        className,
      )}
      aria-label={copied ? "Copied" : `${label} code`}
    >
      <Icon name={copied ? "check" : "content_copy"} size={13} />
      {copied ? "Copied" : label}
    </button>
  );
}

/**
 * Code panel with syntax colours, optional line numbers and a header.
 * `lang="diff"` (or `diff`) shades added and removed lines.
 */
export function CodeBlock({
  code,
  lang = "",
  title,
  lineNumbers,
  className,
  maxHeight,
  actions,
  streaming,
  wrap,
  copyText,
}: {
  code: string;
  lang?: string;
  title?: ReactNode;
  lineNumbers?: boolean;
  className?: string;
  maxHeight?: number;
  actions?: ReactNode;
  streaming?: boolean;
  wrap?: boolean;
  /** What Copy puts on the clipboard when it differs from what is shown (e.g. a masked secret). */
  copyText?: string;
}) {
  const isDiff = lang.toLowerCase() === "diff";
  const trimmed = code.replace(/\n$/, "");
  const lines = useMemo(() => splitLines(tokenize(trimmed, lang)), [trimmed, lang]);
  const showNums = lineNumbers ?? lines.length > 3;
  const gutter = String(lines.length).length;

  return (
    <div className={cx("code-surface group/code my-3 overflow-hidden rounded-xl", className)}>
      <div className="flex h-9 items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-head)] pl-3.5 pr-1.5">
        <span className="truncate text-[12.5px] font-medium text-fg-3">{title ?? langLabel(lang)}</span>
        <div className="flex items-center gap-1">
          {streaming && <span className="text-[12px] text-fg-3">Writing…</span>}
          {actions}
          {!streaming && <CopyButton text={copyText ?? trimmed} />}
        </div>
      </div>
      <div className="overflow-auto" style={maxHeight ? { maxHeight } : undefined}>
        <pre className={cx("py-3 text-[13.5px] leading-[1.7]", wrap ? "whitespace-pre-wrap break-words" : "w-max min-w-full")}>
          <code>
            {lines.map((line, i) => {
              const first = line[0]?.v[0];
              const add = isDiff && first === "+";
              const del = isDiff && first === "-";
              return (
                <div
                  key={i}
                  className={cx("flex pr-4", add && "bg-[var(--code-add-bg)]", del && "bg-[var(--code-del-bg)]")}
                >
                  {showNums && (
                    <span
                      className="sticky left-0 select-none bg-[var(--code-bg)] pl-3.5 pr-4 text-right text-[var(--code-ln)]"
                      style={{ minWidth: `${gutter + 3}ch` }}
                      aria-hidden
                    >
                      {i + 1}
                    </span>
                  )}
                  <span className={cx(!showNums && "pl-4", "min-w-0")}>
                    {isDiff ? (
                      <span style={{ color: add ? "var(--code-add-fg)" : del ? "var(--code-del-fg)" : "var(--code-fg)" }}>
                        {line.map((t) => t.v).join("") || " "}
                      </span>
                    ) : line.length === 0 ? (
                      " "
                    ) : (
                      line.map((t, j) => (
                        <span key={j} className={`tok-${t.t}`}>{t.v}</span>
                      ))
                    )}
                  </span>
                </div>
              );
            })}
          </code>
        </pre>
      </div>
    </div>
  );
}

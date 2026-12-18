"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { conversations, chatStream, skills as skillsApi, research as researchApi, search as searchApi, agents as agentsApi, usage as usageApi, permissions as permissionsApi } from "@/lib/api";
import { cx } from "@/lib/cx";
import { useToast } from "@/components/toast";
import { Icon, type IconName, osIcon } from "@/components/icon";
import { Markdown } from "@/components/markdown";
import { CodeBlock } from "@/components/code-block";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Badge, Kbd, StatusDot } from "@/components/ui/surface";
import { EmptyState, LoadingState, Notice, Spinner } from "@/components/ui/feedback";
import { MenuItem, MenuLabel, MenuSeparator, Popover, Segmented } from "@/components/ui/overlay";
import {
  AssistantHeader, Caret, ComposerChip, ComposerShell, CopyMessage, JumpToLatest, ModelSelector,
  SearchIndicator, SendButton, ThinkingBlock, TypingIndicator, UserBubble, useAutoGrow, useNearBottom, extractSources, isErrorText, COMPOSER_CHIP, COMPOSER_CHIP_IDLE,
} from "@/components/chat/parts";

// Daily request budget — kept in sync with the sidebar usage ring (layout.tsx).
const RPM_LIMIT = 50;

type ToolCall = { id?: string; name: string; arguments?: string; tool?: string; params?: Record<string, string>; result?: unknown; error?: string; success?: boolean; duration?: number };
type Message = { id?: string; role: string; content: string; thinking?: string; message_type?: string; tool_calls_json?: ToolCall[]; tool_call_id?: string; interrupted?: boolean };
type AgentInfo = { id: string; name: string; hostname?: string; os?: string; workspace: string; status: string; tools?: string[]; last_seen?: string };

function agentRelTime(iso?: string): string {
  if (!iso) return "never";
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Friendly OS name for an agent card ("darwin" reads as macOS). */
function osLabel(os?: string): string {
  const l = (os || "").toLowerCase();
  if (!l) return "Unknown OS";
  if (l.includes("darwin") || l.includes("mac")) return "macOS";
  if (l.includes("win")) return "Windows";
  if (l.includes("linux")) return "Linux";
  return os as string;
}

function fmtSize(size: number): string {
  return size > 1024 ? `${(size / 1024).toFixed(1)}K` : `${size}B`;
}

function parseThinkTags(text: string) {
  // Tolerate leading whitespace/newlines the model may emit before <think>.
  const t = text.replace(/^\s+/, "");
  const match = t.match(/^<think>([\s\S]*?)<\/think>\s*([\s\S]*)$/);
  if (match) return { thinking: match[1].trim(), content: match[2].trim() };
  const open = t.match(/^<think>([\s\S]*)$/);
  if (open) return { thinking: open[1].trim(), content: "" };
  return { thinking: "", content: text };
}


// File extension → highlighter language, so files the agent reads keep their colours.
const EXT_LANG: Record<string, string> = {
  ts: "ts", tsx: "tsx", js: "js", jsx: "jsx", mjs: "js", cjs: "js", json: "json", py: "python",
  sh: "sh", bash: "bash", zsh: "zsh", go: "go", rs: "rust", java: "java", c: "c", h: "c", cpp: "cpp",
  cc: "cpp", hpp: "cpp", cs: "cs", kt: "kotlin", swift: "swift", php: "php", sql: "sql", yml: "yaml",
  yaml: "yaml", css: "css", scss: "scss", md: "md", toml: "toml", ini: "ini", env: "env",
};

function langFromPath(path?: string): string {
  if (!path) return "text";
  const base = (path.split(/[\\/]/).pop() || "").toLowerCase();
  if (base === "dockerfile") return "dockerfile";
  if (base === "makefile") return "makefile";
  const ext = base.includes(".") ? base.split(".").pop() || "" : "";
  return EXT_LANG[ext] ?? "text";
}

type DiffLine = { type: "add" | "del" | "ctx"; text: string };

// LCS line diff (old → new). Bounded so huge writes fall back to add-only.
function diffLines(oldStr: string, newStr: string): DiffLine[] {
  const a = oldStr.length ? oldStr.split("\n") : [];
  const b = newStr.length ? newStr.split("\n") : [];
  const m = a.length, n = b.length;
  if (m === 0) return b.map((t) => ({ type: "add" as const, text: t }));
  if (n === 0) return a.map((t) => ({ type: "del" as const, text: t }));
  if (m * n > 250_000) {
    // Too big for LCS — show removed then added rather than a true interleaving.
    return [...a.map((t) => ({ type: "del" as const, text: t })), ...b.map((t) => ({ type: "add" as const, text: t }))];
  }
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { out.push({ type: "ctx", text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: "del", text: a[i] }); i++; }
    else { out.push({ type: "add", text: b[j] }); j++; }
  }
  while (i < m) out.push({ type: "del", text: a[i++] });
  while (j < n) out.push({ type: "add", text: b[j++] });
  return out;
}

// Parse a `git diff` unified patch into colored DiffLines (headers dropped, @@ kept as context).
function parseUnifiedDiff(text: string): DiffLine[] {
  const out: DiffLine[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git") || line.startsWith("index ") || line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("new file") || line.startsWith("deleted file") || line.startsWith("similarity ") || line.startsWith("rename ")) continue;
    if (line.startsWith("@@")) out.push({ type: "ctx", text: line });
    else if (line.startsWith("+")) out.push({ type: "add", text: line.slice(1) });
    else if (line.startsWith("-")) out.push({ type: "del", text: line.slice(1) });
    else out.push({ type: "ctx", text: line.startsWith(" ") ? line.slice(1) : line });
  }
  return out;
}

const DIFF_MAX_LINES = 200;

/** Line diff on the code surface: added lines tinted, removed lines tinted, long diffs capped. */
function DiffView({ diff, className }: { diff: DiffLine[]; className?: string }) {
  const shown = diff.slice(0, DIFF_MAX_LINES);
  const hidden = diff.length - shown.length;
  return (
    <div className={cx("code-surface overflow-hidden rounded-xl", className)}>
      <pre className="py-2 text-[12.5px] leading-[1.65]">
        {shown.map((d, i) => {
          const fg = d.type === "add" ? "var(--code-add-fg)" : d.type === "del" ? "var(--code-del-fg)" : undefined;
          const hunk = d.type === "ctx" && d.text.startsWith("@@");
          return (
            <div
              key={i}
              className={cx("flex pr-3", d.type === "add" && "bg-[var(--code-add-bg)]", d.type === "del" && "bg-[var(--code-del-bg)]")}
            >
              <span className="w-7 shrink-0 select-none text-center" style={{ color: fg ?? "var(--code-ln)" }}>
                {d.type === "add" ? "+" : d.type === "del" ? "-" : " "}
              </span>
              <span
                className="min-w-0 flex-1 whitespace-pre-wrap break-all"
                style={{ color: fg ?? (hunk ? "var(--code-ln)" : "var(--code-fg)") }}
              >
                {d.text || " "}
              </span>
            </div>
          );
        })}
      </pre>
      {hidden > 0 && (
        <div className="border-t border-[var(--code-border)] bg-[var(--code-head)] px-3 py-1.5 text-[12px] text-fg-3">
          … {hidden} more line{hidden > 1 ? "s" : ""}
        </div>
      )}
    </div>
  );
}

// The agent's three modes. Ordered least to most restrictive so the control
// reads as a dial rather than an arbitrary list.
const AGENT_MODES = [
  { id: "auto", label: "Auto", icon: "bolt",
    hint: "Runs on its own. Asks before deleting, pushing, or reading secrets." },
  { id: "manual", label: "Manual", icon: "front_hand",
    hint: "Reads freely. Asks before every change and every command." },
  { id: "readonly", label: "Read-only", icon: "visibility",
    hint: "Explores and explains. Cannot edit files or run commands." },
] as const;

type PendingPermission = {
  id: string; tool: string; params: Record<string, string>;
  permission: string; pattern: string; mode: string;
};

// The approval prompt. Shown inline where the tool call would appear, because
// the decision is about *this* step of the work — putting it in a modal would
// divorce it from the context the user needs to judge it.
function PermissionPrompt({ req, onReply }: {
  req: PendingPermission;
  onReply: (reply: "once" | "always" | "reject", message?: string) => void;
}) {
  const [message, setMessage] = useState("");
  const [showMessage, setShowMessage] = useState(false);
  const [sentKind, setSentKind] = useState<"once" | "always" | "reject" | null>(null);
  const sent = sentKind !== null;

  function reply(kind: "once" | "always" | "reject") {
    if (sent) return;
    setSentKind(kind);
    onReply(kind, kind === "reject" ? message.trim() || undefined : undefined);
  }

  const isEdit = req.tool === "edit_file";
  const isWrite = req.tool === "write_file";
  const diff = isEdit
    ? diffLines(String(req.params.old_text ?? ""), String(req.params.new_text ?? ""))
    : isWrite
      ? diffLines("", String(req.params.content ?? ""))
      : [];

  // What exactly is being asked for. A filename alone isn't enough to approve
  // an edit, so show the change itself; for bash, show the whole command.
  const target = req.tool === "bash" ? String(req.params.command ?? "") : String(req.params.path ?? "");
  const reason = req.tool === "bash"
    ? `Runs a command on your machine`
    : isEdit || isWrite
      ? `Changes a file on your machine`
      : `Reads a file that may contain credentials`;

  return (
    <div role="group" aria-label="Permission needed" className="animate-fade-in overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-sm">
      <div className="flex items-start gap-3 px-4 pt-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-warning-bg text-warning">
          <Icon name="shield_question" size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14.5px] font-semibold text-fg">Permission needed</span>
            <Badge>{req.tool}</Badge>
          </div>
          <p className="mt-0.5 text-[13px] text-fg-3">{reason}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 px-4 pt-3">
        {target && (
          <div className="code-surface break-all rounded-xl px-3 py-2 text-[13px] leading-relaxed">
            {req.tool === "bash" && <span className="select-none text-[var(--code-ln)]">$ </span>}
            {target}
          </div>
        )}

        {diff.length > 0 && <DiffView diff={diff} />}

        {showMessage && (
          <Input
            autoFocus
            inputSize="sm"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") reply("reject"); }}
            placeholder="Tell it what to do instead (optional)"
            aria-label="Message for the agent"
          />
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/60 px-4 py-3">
        <Button size="sm" variant="primary" onClick={() => reply("once")} disabled={sent} loading={sentKind === "once"}>
          Allow once
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => reply("always")}
          disabled={sent}
          loading={sentKind === "always"}
          title={req.tool === "bash"
            ? `Stops asking for similar commands in this chat`
            : `Stops asking for this file in this chat`}
        >
          Always allow
        </Button>
        <Button
          size="sm"
          variant="danger-ghost"
          className="ml-auto"
          onClick={() => (showMessage ? reply("reject") : setShowMessage(true))}
          disabled={sent}
          loading={sentKind === "reject"}
        >
          {showMessage ? "Send rejection" : "Reject"}
        </Button>
      </div>
      <p className="sr-only" aria-live="polite">{sent ? "Sending your decision…" : ""}</p>
    </div>
  );
}

// Friendly verb per tool; the raw tool name stays in the tooltip.
const TOOL_META: Record<string, { icon: IconName; label: string }> = {
  read_file: { icon: "description", label: "Read" },
  write_file: { icon: "edit_document", label: "Write" },
  edit_file: { icon: "find_replace", label: "Edit" },
  bash: { icon: "terminal", label: "Run" },
  grep: { icon: "search", label: "Search" },
  glob: { icon: "folder_open", label: "Find files" },
  ls: { icon: "folder", label: "List" },
};

function ToolCallBlock({ tool, params, result, error, success, duration, isLive }: {
  tool: string; params: Record<string, string>;
  result?: unknown; error?: string; success?: boolean; duration?: number; isLive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const meta = TOOL_META[tool];
  const isPending = success === undefined && !error;
  const running = isPending && isLive;

  function formatResult(r: unknown): string {
    if (typeof r === "string") return r;
    if (!r || typeof r !== "object") return JSON.stringify(r, null, 2);
    const obj = r as Record<string, unknown>;
    if (obj.content && typeof obj.content === "string") return obj.content;
    if (obj.output && typeof obj.output === "string") return obj.output;
    if (obj.entries && Array.isArray(obj.entries)) {
      return (obj.entries as {name: string; type: string; size?: number}[])
        .map(e => `${e.name}${e.type === "dir" ? "/" : ""}${e.size ? `  (${fmtSize(e.size)})` : ""}`)
        .join("\n");
    }
    if (obj.results && Array.isArray(obj.results)) {
      return (obj.results as {file: string; matches: string[]}[])
        .map(r => `${r.file}\n${(r.matches||[]).join("\n")}`)
        .join("\n\n");
    }
    if (obj.files && Array.isArray(obj.files)) {
      return (obj.files as {path: string; size?: number; is_dir?: boolean}[])
        .map(f => `${f.path}${f.is_dir ? "/" : ""}`)
        .join("\n");
    }
    if (obj.edited) return `Edited ${obj.edited}`;
    if (obj.written) return `Wrote ${obj.written} bytes to ${obj.path || "file"}`;
    return JSON.stringify(r, null, 2);
  }

  const summary = tool === "bash" && params.command ? `$ ${String(params.command).slice(0, 80)}`
    : (tool === "read_file" || tool === "write_file" || tool === "edit_file" || tool === "grep" || tool === "glob") && params.path ? String(params.path)
    : tool === "ls" ? (params.path || ".") : "";

  // File-change diff (like OpenCode / Claude Code): edit_file has old→new, write_file is all-new.
  const isEdit = tool === "edit_file";
  const isWrite = tool === "write_file";
  const diffOld = isEdit ? String(params.old_text ?? "") : "";
  const diffNew = isEdit ? String(params.new_text ?? "") : isWrite ? String(params.content ?? "") : "";
  const showDiff = (isEdit || isWrite) && (diffOld.length > 0 || diffNew.length > 0);
  const diff = showDiff ? diffLines(diffOld, diffNew) : [];
  const added = diff.reduce((n, d) => n + (d.type === "add" ? 1 : 0), 0);
  const removed = diff.reduce((n, d) => n + (d.type === "del" ? 1 : 0), 0);

  return (
    <div className={cx("overflow-hidden rounded-xl border bg-surface transition-colors", running ? "border-line-strong shadow-xs" : "border-line")}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] transition-colors hover:bg-surface-2"
      >
        <span
          className={cx(
            "grid h-6 w-6 shrink-0 place-items-center rounded-md",
            success === false ? "bg-error-bg text-error" : "bg-surface-2 text-fg-2",
          )}
        >
          {running ? <Spinner size={13} /> : <Icon name={meta?.icon ?? "build"} size={14} />}
        </span>
        <span className="shrink-0 font-medium text-fg" title={tool}>{meta?.label ?? tool}</span>
        <span className="min-w-0 flex-1 truncate text-fg-3">{summary}</span>
        <span className="flex shrink-0 items-center gap-2">
          {showDiff && (added > 0 || removed > 0) && (
            <span className="flex items-center gap-1 text-[12px] font-medium tabular">
              {added > 0 && <span className="text-success">+{added}</span>}
              {removed > 0 && <span className="text-error">-{removed}</span>}
            </span>
          )}
          {duration != null && duration > 0 && (
            <span className="hidden text-[12px] text-fg-4 tabular sm:inline">
              {duration > 1000 ? `${(duration/1000).toFixed(1)}s` : `${duration}ms`}
            </span>
          )}
          {success === true && <Icon name="check_circle" size={15} className="text-success" title="Succeeded" />}
          {success === false && <Icon name="cancel" size={15} className="text-error" title="Failed" />}
          <Icon name="expand_more" size={15} className={cx("text-fg-3 transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="border-t border-line p-2.5">
          {error ? (
            <div className="flex items-start gap-2 rounded-lg bg-error-bg px-3 py-2 text-[13px] text-error">
              <Icon name="error" size={15} className="mt-0.5" />
              <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words font-[inherit]">{error}</pre>
            </div>
          ) : showDiff ? (
            <DiffView diff={diff} />
          ) : result ? (
            tool === "read_file" ? (
              <CodeBlock code={formatResult(result)} lang={langFromPath(params.path)} maxHeight={380} className="!my-0" />
            ) : (
              <CodeBlock
                code={formatResult(result)}
                lang="text"
                title={tool === "bash" ? "Output" : "Result"}
                lineNumbers={false}
                wrap
                maxHeight={380}
                className="!my-0"
              />
            )
          ) : isLive ? (
            <div className="flex items-center gap-2 px-1 py-1 text-[13px] text-fg-3">
              <Spinner size={13} />
              Running…
            </div>
          ) : (
            <div className="px-1 py-1 text-[13px] text-fg-3">No result was recorded for this step.</div>
          )}
        </div>
      )}
    </div>
  );
}

/** Back bar used by the file viewer and the diff viewer in the side panel. */
function PanelBack({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <div className="sticky top-0 z-[1] flex items-center gap-1.5 border-b border-line bg-panel px-2 py-1.5">
      <IconButton icon="arrow_back" label="Back" size="sm" onClick={onBack} />
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg" title={label}>{label}</span>
    </div>
  );
}

/** Chip-styled menu trigger for the composer toolbar (agent + permission mode). */
function chipClass(on: boolean) {
  return cx(COMPOSER_CHIP, "max-w-[200px]", on ? "border-line-strong bg-surface-2 text-fg" : COMPOSER_CHIP_IDLE);
}

/* ---- Empty state ---- */

const AGENT_STARTERS: { icon: IconName; title: string; prompt: string }[] = [
  { icon: "account_tree", title: "Map the codebase", prompt: "Give me a tour of this workspace: the main folders, what each part does, and where to start reading." },
  { icon: "build", title: "Fix a failing test", prompt: "Run the test suite, find the first failing test, and fix the underlying bug." },
  { icon: "find_replace", title: "Refactor a function", prompt: "Find the longest function in this project and refactor it into smaller, well-named pieces." },
  { icon: "difference", title: "Review my changes", prompt: "Look at the uncommitted git changes and review them for bugs and missing edge cases." },
];

function AgentWelcome({
  agent,
  modeLabel,
  onPick,
  onChooseAgent,
}: {
  agent: AgentInfo | null;
  modeLabel: string;
  onPick: (prompt: string) => void;
  onChooseAgent: () => void;
}) {
  return (
    <div className="animate-fade-in flex flex-col items-center pb-6 pt-[6vh] text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-surface text-fg shadow-xs">
        <Icon name="terminal" size={24} />
      </div>
      <h2 className="mt-5 text-[24px] font-semibold tracking-tight text-fg">What should the agent work on?</h2>
      {agent ? (
        <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[14px] text-fg-3">
          <StatusDot tone="success" />
          <span>
            Connected to <span className="font-medium text-fg-2">{agent.name}</span>
            {agent.workspace && <> · {agent.workspace}</>}
          </span>
          <span className="text-fg-4">·</span>
          <span>{modeLabel} mode</span>
        </p>
      ) : (
        <div className="mt-2 flex flex-col items-center gap-3">
          <p className="text-[14px] text-fg-3">No agent selected. Pick one to let it read files and run commands.</p>
          <Button size="sm" variant="secondary" icon="dns" onClick={onChooseAgent}>Choose an agent</Button>
        </div>
      )}
      <div className="mt-8 grid w-full gap-2.5 sm:grid-cols-2">
        {AGENT_STARTERS.map((s) => (
          <button
            key={s.title}
            type="button"
            onClick={() => onPick(s.prompt)}
            className="group flex items-start gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-sm"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-fg-2 transition-colors group-hover:text-fg">
              <Icon name={s.icon} size={15} />
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-medium text-fg">{s.title}</span>
              <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-fg-3">{s.prompt}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---- Main page ---- */

const SLASH_COMMANDS = [
  { name: "help", icon: "help", description: "Show all commands" },
  { name: "compact", icon: "compress", description: "Summarize context to free tokens" },
  { name: "clear", icon: "delete_sweep", description: "Start new conversation" },
  { name: "model", icon: "smart_toy", description: "Switch AI model" },
  { name: "agent", icon: "terminal", description: "Select coding agent" },
  { name: "skills", icon: "psychology", description: "Browse prompt templates" },
  { name: "search", icon: "search", description: "Toggle web search mode" },
  { name: "research", icon: "travel_explore", description: "Toggle deep research mode" },
  { name: "export", icon: "download", description: "Export conversation as markdown" },
  { name: "cost", icon: "payments", description: "Show token usage" },
  { name: "undo", icon: "undo", description: "Undo last file change (git)" },
  { name: "diff", icon: "difference", description: "Show file changes (git)" },
  { name: "logout", icon: "logout", description: "Disconnect" },
];

export default function AgentConversationPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const id = params.id as string;

  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const [streamThinking, setStreamThinking] = useState("");
  const [chatMode, setChatMode] = useState<"chat" | "search" | "research">("chat");
  const [researchProgress, setResearchProgress] = useState<{ status: string; round: number; sources: number } | null>(null);
  const [searchPhase, setSearchPhase] = useState<"idle" | "searching" | "reading" | "answering">("idle");
  const [searchResults, setSearchResults] = useState<{ title: string; url: string }[]>([]);
  const [showSkills, setShowSkills] = useState(false);
  const [skillsList, setSkillsList] = useState<{ id: string; name: string; content: string; category: string }[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<AgentInfo | null>(null);
  const [showAgentPicker, setShowAgentPicker] = useState(false);
  const [agentsList, setAgentsList] = useState<AgentInfo[]>([]);
  const [showAgentPanel, setShowAgentPanel] = useState(true);
  // Below the lg breakpoint the panel opens as a sheet instead of a column.
  const [mobilePanel, setMobilePanel] = useState(false);
  const [panelTab, setPanelTab] = useState<"agents" | "files">("agents");
  const [filesAgent, setFilesAgent] = useState<AgentInfo | null>(null);
  type FEntry = { name: string; type: string; size?: number };
  const [fTree, setFTree] = useState<Record<string, FEntry[]>>({});
  const [fOpen, setFOpen] = useState<Set<string>>(new Set());
  const [fChanged, setFChanged] = useState<Set<string>>(new Set());
  const [fLoading, setFLoading] = useState(false);
  const [fView, setFView] = useState<{ name: string; content: string } | null>(null);
  const filesAgentRef = useRef<AgentInfo | null>(null);
  filesAgentRef.current = filesAgent;
  const fOpenRef = useRef<Set<string>>(new Set());
  fOpenRef.current = fOpen;
  const treeRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Files sub-tab: the workspace tree vs. the git changes view.
  const [filesSubTab, setFilesSubTab] = useState<"tree" | "changes">("tree");
  const filesSubTabRef = useRef<"tree" | "changes">("tree");
  filesSubTabRef.current = filesSubTab;
  const [chState, setChState] = useState<"idle" | "nogit" | "clean" | "ready">("idle");
  const [chFiles, setChFiles] = useState<{ path: string; status: string; added?: number; removed?: number }[]>([]);
  const [chLoading, setChLoading] = useState(false);
  const [chDiff, setChDiff] = useState<{ path: string; lines: DiffLine[] } | null>(null);
  const [toolCalls, setToolCalls] = useState<{tool: string; params: Record<string, string>; result?: unknown; error?: string; success?: boolean; duration?: number}[]>([]);
  const [pendingPermission, setPendingPermission] = useState<PendingPermission | null>(null);
  const [showModePicker, setShowModePicker] = useState(false);
  // Persisted per browser, not per conversation: the mode is a statement about
  // how much you trust the agent right now, and re-picking it every chat is the
  // kind of friction that makes people leave it on the most permissive setting.
  const [agentMode, setAgentMode] = useState<string>("auto");
  useEffect(() => {
    const saved = localStorage.getItem("agentMode");
    if (saved && AGENT_MODES.some(m => m.id === saved)) setAgentMode(saved);
  }, []);
  function changeMode(m: string) {
    setAgentMode(m);
    localStorage.setItem("agentMode", m);
  }
  const [showSlashCommands, setShowSlashCommands] = useState(false);
  const [slashFilter, setSlashFilter] = useState("");
  const [slashSelected, setSlashSelected] = useState(0);
  const [modelMenuSignal, setModelMenuSignal] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const promptApplied = useRef(false);
  const stopRef = useRef<() => void>(() => {});
  const streamingRef = useRef(false);
  streamingRef.current = streaming;
  const nearBottom = useNearBottom(scrollRef, !loading);
  // Keyed on `loading` too: a ?prompt= prefill lands before the textarea mounts.
  useAutoGrow(taRef, loading ? "" : input, 200);

  // ESC anywhere interrupts a running agent turn.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && streamingRef.current) {
        e.preventDefault();
        stopRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Escape closes the mobile panel sheet.
  useEffect(() => {
    if (!mobilePanel) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMobilePanel(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobilePanel]);

  function loadAgents() {
    agentsApi.list().then((list: AgentInfo[]) => {
      const arr = Array.isArray(list) ? list : [];
      setAgentsList(arr);
      setSelectedAgent((cur) => {
        if (cur) {
          // Keep selection in sync with fresh status
          const fresh = arr.find((a) => a.id === cur.id);
          return fresh || cur;
        }
        const online = arr.filter((a) => a.status === "online");
        return online.length > 0 ? online[0] : null;
      });
    }).catch(() => {});
  }

  // Auto-refresh agent list every 5s
  useEffect(() => {
    loadAgents();
    const t = setInterval(loadAgents, 5000);
    return () => clearInterval(t);
  }, []);

  async function disconnectAgent(agentId: string) {
    try {
      await agentsApi.disconnect(agentId);
      if (selectedAgent?.id === agentId) setSelectedAgent(null);
      loadAgents();
    } catch {
      toast("Failed to disconnect agent", "error");
    }
  }

  // ---- Workspace file TREE (uses the agent's remote ls / read_file) ----
  async function loadDir(agent: AgentInfo, path: string) {
    try {
      const res = await agentsApi.exec(agent.id, "ls", path ? { path } : {});
      const entries = (Array.isArray(res?.entries) ? res.entries : Array.isArray(res) ? res : []) as FEntry[];
      setFTree((prev) => ({ ...prev, [path]: entries }));
    } catch {
      /* per-dir errors are non-fatal */
    }
  }

  async function openFilesFor(agent: AgentInfo) {
    setFilesAgent(agent);
    setPanelTab("files");
    setShowAgentPanel(true);
    setFTree({});
    setFOpen(new Set());
    setFView(null);
    setChDiff(null);
    setChState("idle");
    setFLoading(true);
    await loadDir(agent, "");
    setFLoading(false);
  }

  function toggleDir(path: string) {
    setFOpen((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
        const agent = filesAgentRef.current;
        if (agent && !fTree[path]) loadDir(agent, path);
      }
      return next;
    });
  }

  async function viewAgentFile(path: string) {
    const agent = filesAgentRef.current;
    if (!agent) return;
    setFLoading(true);
    try {
      const res = await agentsApi.exec(agent.id, "read_file", { path });
      const content = res?.content ?? res?.text ?? (typeof res === "string" ? res : JSON.stringify(res, null, 2));
      setFView({ name: path.split("/").pop() || path, content: String(content) });
    } catch {
      toast("Couldn't read file", "error");
    } finally {
      setFLoading(false);
    }
  }

  // Re-list the root + every expanded folder (called after the agent touches files).
  function refreshTree() {
    const agent = filesAgentRef.current;
    if (!agent) return;
    ["", ...Array.from(fOpenRef.current)].forEach((p) => loadDir(agent, p));
  }

  // Debounced live refresh while the agent works; optionally flag a changed path.
  function scheduleTreeRefresh(changedPath?: string) {
    if (changedPath) setFChanged((prev) => new Set(prev).add(changedPath));
    if (!filesAgentRef.current) return;
    if (treeRefreshTimer.current) clearTimeout(treeRefreshTimer.current);
    treeRefreshTimer.current = setTimeout(() => {
      refreshTree();
      if (filesSubTabRef.current === "changes") loadChanges();
    }, 700);
  }

  // ---- Git "Changes" view (runs git in the agent workspace over the bash tool) ----
  const STATUS_MAP: Record<string, string> = { "??": "untracked", "A": "added", "M": "modified", "D": "deleted", "R": "renamed", "C": "copied" };

  async function loadChanges() {
    const agent = filesAgentRef.current;
    if (!agent) return;
    setChLoading(true);
    try {
      // Two separate calls (not one shell pipeline) so this works on Windows cmd.exe
      // agents too — no `&&`, `echo` marker, or POSIX-only `2>/dev/null`. `2>&1` is
      // understood by both cmd and POSIX shells.
      const statusRes = await agentsApi.exec(agent.id, "bash", { command: "git status --porcelain=v1 2>&1" });
      const statusOut: string = String(statusRes?.output ?? statusRes?.stdout ?? "");
      if (/not a git repository/i.test(statusOut)) { setChState("nogit"); setChFiles([]); return; }

      const numRes = await agentsApi.exec(agent.id, "bash", { command: "git diff --numstat HEAD 2>&1" });
      const numOut: string = String(numRes?.output ?? numRes?.stdout ?? "");
      // numstat: added\tremoved\tpath (non-matching lines, e.g. errors, are ignored)
      const stats = new Map<string, { added: number; removed: number }>();
      for (const l of numOut.split("\n")) {
        const m = l.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
        if (m) stats.set(m[3].trim(), { added: m[1] === "-" ? 0 : +m[1], removed: m[2] === "-" ? 0 : +m[2] });
      }
      const files = statusOut.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.trim()).map((l) => {
        const code = l.slice(0, 2).trim();
        const path = l.slice(3).trim().replace(/^"|"$/g, "");
        const st = stats.get(path);
        return { path, status: STATUS_MAP[code[0]] || STATUS_MAP[code] || "modified", added: st?.added, removed: st?.removed };
      });
      setChFiles(files);
      setChState(files.length ? "ready" : "clean");
    } catch {
      setChState("nogit");
    } finally {
      setChLoading(false);
    }
  }

  async function viewChange(file: { path: string; status: string }) {
    const agent = filesAgentRef.current;
    if (!agent) return;
    setChLoading(true);
    try {
      let lines: DiffLine[];
      if (file.status === "untracked") {
        const r = await agentsApi.exec(agent.id, "read_file", { path: file.path });
        lines = diffLines("", String(r?.content ?? r?.text ?? ""));
      } else {
        const r = await agentsApi.exec(agent.id, "bash", { command: `git diff HEAD -- "${file.path}" 2>&1` });
        lines = parseUnifiedDiff(String(r?.output ?? r?.stdout ?? ""));
      }
      setChDiff({ path: file.path, lines });
    } catch {
      toast("Couldn't load diff", "error");
    } finally {
      setChLoading(false);
    }
  }

  useEffect(() => {
    conversations
      .get(id)
      .then((data) => {
        const m = data.model || "";
        setModel(m);
        setSelectedModel(m);
        setTitle(data.title || null);
        setMessages(
          (data.messages || []).map(
            (m: { id: string; role: string; content: string; thinking?: string; message_type?: string; tool_calls_json?: ToolCall[]; tool_call_id?: string }) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              thinking: m.thinking || undefined,
              message_type: m.message_type || "text",
              tool_calls_json: m.tool_calls_json || undefined,
              tool_call_id: m.tool_call_id || undefined,
              interrupted: (m as { interrupted?: boolean }).interrupted || undefined,
            })
          )
        );
        if (!promptApplied.current) {
          const prompt = searchParams.get("prompt");
          if (prompt && (data.messages || []).length === 0) {
            setInput(prompt);
          }
          promptApplied.current = true;
        }
      })
      .catch(() => {
        setLoadError(true);
        toast("Failed to load conversation", "error");
      })
      .finally(() => setLoading(false));

    loadAgents();
  }, [id, searchParams, toast]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Only auto-scroll if the user is already near the bottom, so they can scroll up
    // to read earlier messages while the model is still generating. Tool steps and
    // approval prompts count too, so a blocking prompt doesn't land off-screen.
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (nearBottom) el.scrollTo({ top: el.scrollHeight });
  }, [messages, streamContent, streamThinking, toolCalls, pendingPermission]);

  // When a response finishes (streaming ends), snap to the end so the new complete
  // answer is fully visible — even if the user scrolled up while it was generating.
  useEffect(() => {
    if (streaming) return;
    const t = setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }, 120);
    return () => clearTimeout(t);
  }, [streaming]);

  async function send() {
    if (!input.trim() || streaming) return;
    const userMsg: Message = { role: "user", content: input };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput("");
    setStreaming(true);
    setStreamContent("");
    setStreamThinking("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await chatStream({
        conversation_id: id,
        content: userMsg.content,
        agent_id: selectedAgent?.id,
        agent_mode: agentMode,
        ...(selectedModel && selectedModel !== model ? { model: selectedModel } : {}),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const errMsg = err.detail || err.text || "Request failed";
        toast(`Error: ${errMsg}`, "error");
        setMessages([
          ...updated,
          { role: "assistant", content: `Error: ${errMsg}` },
        ]);
        setStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");

      const decoder = new TextDecoder();
      let buffer = "";
      let rawContent = "";
      let rawThinking = "";
      let lastFlush = 0;

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          try {
            const msg = JSON.parse(data);
            if (msg.type === "token") {
              if (msg.content) rawContent += msg.content;
              if (msg.reasoning) rawThinking += msg.reasoning;

              // Throttle to ~15fps: re-parsing the whole growing message on every token
              // is O(n^2) and lags long answers. The final content comes from the reload.
              const now = Date.now();
              if (now - lastFlush > 66) {
                lastFlush = now;
                const parsed = parseThinkTags(rawContent);
                const thinking = rawThinking || parsed.thinking;
                const content = parsed.content;
                if (thinking) setStreamThinking(thinking);
                if (content) setStreamContent(content);
                else if (rawContent && parsed.thinking) setStreamContent("");
              }
            } else if (msg.type === "content_reset") {
              // The model wrote a tool call out as text instead of calling it. The
              // backend recovered it and is about to run it, so drop the raw markup
              // we already streamed and keep only the prose around it.
              rawContent = msg.content || "";
              lastFlush = 0;
              setStreamContent(parseThinkTags(rawContent).content);
            } else if (msg.type === "permission_request") {
              // The backend turn is blocked on our answer. Nothing else arrives
              // until we reply, so surfacing this immediately matters.
              setPendingPermission({
                id: msg.id, tool: msg.tool, params: msg.params || {},
                permission: msg.permission, pattern: msg.pattern, mode: msg.mode,
              });
            } else if (msg.type === "permission_resolved") {
              setPendingPermission(prev => (prev && prev.id === msg.id ? null : prev));
            } else if (msg.type === "tool_call") {
              setToolCalls(prev => [...prev, { tool: msg.tool, params: msg.params }]);
              // Live file tree: reflect files the agent creates/edits as it works.
              if ((msg.tool === "write_file" || msg.tool === "edit_file") && msg.params?.path) {
                scheduleTreeRefresh(String(msg.params.path));
              } else if (msg.tool === "bash") {
                scheduleTreeRefresh();
              }
            } else if (msg.type === "tool_result") {
              setToolCalls(prev => prev.map((tc, i) =>
                i === prev.length - 1 ? { ...tc, result: msg.result, error: msg.error, success: msg.success, duration: msg.duration_ms } : tc
              ));
            } else if (msg.type === "done") {
              setStreamContent("");
              setStreamThinking("");
              setToolCalls([]);
              // The turn ended (possibly because a request timed out server-side);
              // an approval prompt for it is no longer answerable.
              setPendingPermission(null);
              refreshTree(); // final sync of the file tree after the turn
              conversations.get(id).then((data) => {
                setMessages(
                  (data.messages || []).map(
                    (msg: { id: string; role: string; content: string; thinking?: string; message_type?: string; tool_calls_json?: ToolCall[]; tool_call_id?: string; interrupted?: boolean }) => ({
                      id: msg.id, role: msg.role, content: msg.content,
                      thinking: msg.thinking || undefined,
                      message_type: msg.message_type || "text",
                      tool_calls_json: msg.tool_calls_json || undefined,
                      tool_call_id: msg.tool_call_id || undefined,
                      interrupted: msg.interrupted || undefined,
                    })
                  )
                );
              }).catch(() => {
                const parsed = parseThinkTags(rawContent);
                setMessages([...updated, {
                  role: "assistant",
                  content: parsed.content || rawContent || "No response",
                  thinking: rawThinking || parsed.thinking || undefined,
                }]);
              });
            } else if (msg.type === "error") {
              toast(`Stream error: ${msg.text}`, "error");
              setMessages([
                ...updated,
                { role: "assistant", content: `Error: ${msg.text}` },
              ]);
              setPendingPermission(null);
              setStreamContent("");
              setStreamThinking("");
              setToolCalls([]);
            }
          } catch {
            /* skip malformed */
          }
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        toast(`Error: ${msg}`, "error");
        setMessages([
          ...updated,
          { role: "assistant", content: `Error: ${msg}` },
        ]);
      }
      setStreamContent("");
      setStreamThinking("");
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    if (streamContent || streamThinking) {
      const parsed = parseThinkTags(streamContent);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: parsed.content || streamContent || "",
          thinking: streamThinking || parsed.thinking || undefined,
          interrupted: true,
        },
      ]);
    }
    setStreamContent("");
    setStreamThinking("");
    setToolCalls([]);
    setPendingPermission(null);
    setStreaming(false);
  }
  stopRef.current = stop;

  // The backend turn is parked on a Redis BRPOP waiting for this. If it never
  // arrives the request times out server-side and is treated as a refusal, so
  // a failed POST degrades to "denied" rather than hanging the agent — but tell
  // the user, because a silent 300s stall would be baffling.
  async function replyToPermission(reply: "once" | "always" | "reject", message?: string) {
    const req = pendingPermission;
    if (!req) return;
    try {
      await permissionsApi.reply(req.id, reply, message);
    } catch {
      toast("Couldn't send that decision — the agent will treat it as declined", "error");
    } finally {
      setPendingPermission(null);
    }
  }

  async function sendResearch() {
    if (!input.trim() || streaming) return;
    const query = input.trim();
    const userMsg: Message = { role: "user", content: `**Research:** ${query}` };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput("");
    setStreaming(true);
    setResearchProgress({ status: "planning", round: 0, sources: 0 });

    try {
      const { id: researchId } = await researchApi.start(query, id);
      const res = await researchApi.stream(researchId);
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(trimmed.slice(6));
            setResearchProgress({ status: data.status, round: data.round || 0, sources: data.sources || 0 });
            if (data.status === "done" && data.report) {
              setMessages([...updated, { role: "assistant", content: data.report }]);
            } else if (data.status === "failed") {
              setMessages([...updated, { role: "assistant", content: `Research failed: ${data.report || "Unknown error"}` }]);
            }
          } catch { /* skip */ }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Research failed";
      setMessages([...updated, { role: "assistant", content: `Error: ${msg}` }]);
      toast(msg, "error");
    } finally {
      setStreaming(false);
      setResearchProgress(null);
    }
  }

  async function sendWithSearch() {
    if (!input.trim() || streaming) return;
    const query = input.trim();
    const userMsg: Message = { role: "user", content: query };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput("");
    setStreaming(true);
    setStreamContent("");
    setStreamThinking("");
    setSearchPhase("searching");
    setSearchResults([]);

    try {
      const { results } = await searchApi.web(query, 5);
      setSearchPhase("reading");
      setSearchResults(results.map((r: { title: string; url: string }) => ({ title: r.title, url: r.url })));
      await new Promise((r) => setTimeout(r, 800));
      setSearchPhase("answering");
      const searchContext = results.map((r: { title: string; url: string; snippet: string }, i: number) =>
        `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet}`
      ).join("\n\n");

      const searchPrompt = `Answer this question using the search results below. Cite sources inline with [1], [2], etc. If the results don't contain enough info, say so.\n\nQuestion: ${query}\n\nSearch Results:\n${searchContext}`;

      const controller = new AbortController();
      abortRef.current = controller;

      const res = await chatStream({
        conversation_id: id,
        content: searchPrompt,
        display_content: query,
        model: selectedModel || undefined,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        setMessages([...updated, { role: "assistant", content: `Error: ${err.detail || "Search failed"}` }]);
        setStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");
      const decoder = new TextDecoder();
      let buffer = "";
      let rawContent = "";
      let rawThinking = "";
      let lastFlush = 0;

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          try {
            const msg = JSON.parse(data);
            if (msg.type === "token") {
              if (msg.content) rawContent += msg.content;
              if (msg.reasoning) rawThinking += msg.reasoning;
              const now = Date.now();
              if (now - lastFlush > 66) {
                lastFlush = now;
                const parsed = parseThinkTags(rawContent);
                if (rawThinking || parsed.thinking) setStreamThinking(rawThinking || parsed.thinking);
                if (parsed.content) setStreamContent(parsed.content);
              }
            } else if (msg.type === "done") {
              const parsed = parseThinkTags(rawContent);
              const sourcesFooter = "\n\n---\n**Sources:**\n" + results.map((r: { title: string; url: string }, i: number) =>
                `[${i + 1}] [${r.title}](${r.url})`
              ).join("\n");
              setMessages([...updated, {
                role: "assistant",
                content: (parsed.content || rawContent || "No response") + sourcesFooter,
                thinking: rawThinking || parsed.thinking || undefined,
              }]);
              setStreamContent("");
              setStreamThinking("");
            } else if (msg.type === "error") {
              setMessages([...updated, { role: "assistant", content: `Error: ${msg.text}` }]);
            }
          } catch { /* skip */ }
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const msg = err instanceof Error ? err.message : "Search failed";
        setMessages([...updated, { role: "assistant", content: `Error: ${msg}` }]);
        toast(msg, "error");
      }
    } finally {
      setStreaming(false);
      setStreamContent("");
      setStreamThinking("");
      setSearchPhase("idle");
      setSearchResults([]);
      abortRef.current = null;
    }
  }

  function loadSkills() {
    skillsApi.list().then(setSkillsList).catch(() => {});
  }

  function insertSkill(content: string) {
    setInput((prev) => prev + content);
    setShowSkills(false);
    requestAnimationFrame(() => taRef.current?.focus());
  }

  function submit() {
    if (chatMode === "research") sendResearch();
    else if (chatMode === "search") sendWithSearch();
    else send();
  }

  function pickStarter(prompt: string) {
    setInput(prompt);
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(prompt.length, prompt.length);
    });
  }

  function handleSlashCommand(cmd: string) {
    setShowSlashCommands(false);
    setInput("");
    switch (cmd) {
      case "clear":
        conversations.create({ mode: "agent" }).then((conv: { id: string }) => router.push(`/chat/agent/${conv.id}`)).catch(() => toast("Failed", "error"));
        break;
      case "compact":
        setInput("Please summarize our conversation so far in a few key points.");
        break;
      case "model":
        setModelMenuSignal((n) => n + 1);
        break;
      case "agent":
        loadAgents();
        setShowAgentPicker(true);
        break;
      case "skills":
        loadSkills();
        setShowSkills(true);
        break;
      case "search":
        setChatMode(chatMode === "search" ? "chat" : "search");
        break;
      case "research":
        setChatMode(chatMode === "research" ? "chat" : "research");
        break;
      case "export": {
        const md = messages.map(m => `**${m.role}:** ${m.content}`).join("\n\n---\n\n");
        const blob = new Blob([md], { type: "text/markdown" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = "conversation.md"; a.click();
        URL.revokeObjectURL(url);
        toast("Exported as markdown", "success");
        break;
      }
      case "help":
        // Re-open the command palette listing every command.
        setInput("/");
        setSlashFilter("");
        setSlashSelected(0);
        setShowSlashCommands(true);
        break;
      case "cost": {
        const tokens = Math.round(messages.reduce((sum, m) => sum + (m.content?.length || 0) / 3, 0));
        const modelName = selectedModel || model || "model";
        usageApi.stats(1)
          .then((u: { requests_today?: number }) => {
            const used = u?.requests_today ?? 0;
            const remainPct = Math.max(0, Math.round((1 - used / RPM_LIMIT) * 100));
            toast(`${modelName} · ~${tokens} tokens this chat · ${used}/${RPM_LIMIT} requests today · ${remainPct}% of daily limit left`, "info");
          })
          .catch(() => toast(`${modelName} · ~${tokens} tokens this chat`, "info"));
        break;
      }
      case "undo":
        if (selectedAgent) {
          setInput("Run `git checkout -- .` to undo the last file changes.");
        } else {
          toast("Select an agent first", "info");
        }
        break;
      case "diff":
        if (selectedAgent) {
          setInput("Run `git diff` to show me what files changed.");
        } else {
          toast("Select an agent first", "info");
        }
        break;
      case "logout":
        localStorage.removeItem("token");
        router.push("/login");
        break;
    }
  }

  // Commands matching the current filter (prefix match ranked first, then substring)
  const filteredSlash = SLASH_COMMANDS.filter(c => c.name.includes(slashFilter))
    .sort((a, b) => Number(b.name.startsWith(slashFilter)) - Number(a.name.startsWith(slashFilter)));

  // Tab-complete: fill the input with the highlighted command name (doesn't run it)
  function completeSlash() {
    const cmd = filteredSlash[slashSelected] || filteredSlash[0];
    if (!cmd) return;
    setInput(`/${cmd.name} `);
    setSlashFilter(cmd.name);
    setSlashSelected(0);
  }

  if (loading) return <LoadingState label="Loading conversation…" />;

  const onlineAgents = agentsList.filter((a) => a.status === "online");
  const onlineCount = onlineAgents.length;
  const currentMode = AGENT_MODES.find((m) => m.id === agentMode) ?? AGENT_MODES[0];
  const empty = messages.length === 0 && !streaming;
  const placeholder = streaming
    ? "The agent is working… press Esc to stop"
    : chatMode === "research" ? "What would you like to research?"
    : chatMode === "search" ? "Search the web…"
    : selectedAgent ? `Message ${selectedAgent.name}…` : "Select an agent below…";

  // Consecutive assistant/tool-call messages form one turn under a single header.
  const groups: { role: "user" | "assistant"; items: { m: Message; i: number }[] }[] = [];
  messages.forEach((m, i) => {
    // Tool-role messages are shown inline with the tool_call that produced them.
    if (m.role === "tool") return;
    const role = m.role === "user" ? "user" : "assistant";
    const last = groups[groups.length - 1];
    if (role === "assistant" && last?.role === "assistant") last.items.push({ m, i });
    else groups.push({ role, items: [{ m, i }] });
  });

  // Live (in-flight) turn.
  const liveSearch = streaming && !streamContent && !streamThinking && searchPhase !== "idle";
  const liveTyping = streaming && !streamContent && !streamThinking && searchPhase === "idle" && !researchProgress && !pendingPermission;
  const showLive = (streaming && (toolCalls.length > 0 || !!streamContent || !!streamThinking || liveTyping)) || !!pendingPermission;

  function renderAssistantItem(m: Message, i: number) {
    // Tool call assistant messages — thinking, any prose, then one block per tool call.
    if (m.role === "assistant" && m.message_type === "tool_call" && m.tool_calls_json) {
      const toolResults = messages.filter(rm => rm.role === "tool" && m.tool_calls_json?.some(tc => tc.id === rm.tool_call_id));
      const parsedTc = parseThinkTags(m.content || "");
      const tcThinking = m.thinking || parsedTc.thinking;
      const tcText = parsedTc.content;
      return (
        <div key={m.id || i} className="flex flex-col gap-2">
          {tcThinking && <ThinkingBlock content={tcThinking} />}
          {tcText && <Markdown text={tcText} />}
          <div className="flex flex-col gap-1.5">
            {m.tool_calls_json.map((tc, j) => {
              let params: Record<string, string> = {};
              try { params = JSON.parse(tc.arguments || "{}"); } catch { /* skip */ }
              const resultMsg = toolResults.find(rm => rm.tool_call_id === tc.id);
              let result: unknown = undefined;
              let error: string | undefined;
              let success: boolean | undefined;
              if (resultMsg) {
                try {
                  const parsed = JSON.parse(resultMsg.content);
                  if (parsed.error) { error = parsed.error; success = false; }
                  else { result = parsed; success = true; }
                } catch { result = resultMsg.content; success = true; }
              }
              return <ToolCallBlock key={j} tool={tc.name} params={params} result={result} error={error} success={success} />;
            })}
          </div>
        </div>
      );
    }

    if (m.role === "assistant" && isErrorText(m.content)) {
      return (
        <Notice key={m.id || i} tone="error" title={m.content.startsWith("Research failed") ? "Research failed" : "The agent ran into a problem"}>
          {m.content.replace(/^(Error: |Research failed: )/, "")}
        </Notice>
      );
    }

    return (
      <div key={m.id || i} className="group/msg">
        {m.role === "assistant" && m.thinking && <ThinkingBlock content={m.thinking} />}
        {m.content && <Markdown text={m.content} sources={extractSources(m.content)} />}
        {(m.content || (m.role === "assistant" && m.interrupted)) && (
          <div className="mt-2 flex items-center gap-1">
            {m.content && <CopyMessage text={m.content} />}
            {m.role === "assistant" && m.interrupted && (
              <span className="inline-flex items-center gap-1.5 px-2 text-[12.5px] text-fg-3">
                <Icon name="stop_circle" size={14} />
                Stopped by you
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  // Recursive file-tree renderer for the Files panel.
  function renderTree(dir: string, depth: number): ReactNode {
    const entries = fTree[dir];
    if (!entries) return null;
    const sorted = [...entries].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
    return sorted.map((e) => {
      const full = dir ? `${dir}/${e.name}` : e.name;
      const isOpen = fOpen.has(full);
      const changed = fChanged.has(full) || [...fChanged].some((c) => c.split("/").pop() === e.name);
      const isDir = e.type === "dir";
      return (
        <div key={full}>
          <button
            type="button"
            onClick={() => (isDir ? toggleDir(full) : viewAgentFile(full))}
            aria-expanded={isDir ? isOpen : undefined}
            className="flex h-7 w-full items-center gap-1.5 rounded-lg pr-2 text-left text-[13px] transition-colors hover:bg-surface-2"
            style={{ paddingLeft: 6 + depth * 14 }}
          >
            {isDir ? (
              <Icon name="chevron_right" size={14} className={cx("text-fg-4 transition-transform", isOpen && "rotate-90")} />
            ) : (
              <span className="w-[14px] shrink-0" />
            )}
            <Icon name={isDir ? (isOpen ? "folder_open" : "folder") : "description"} size={15} className={isDir ? "text-fg-2" : "text-fg-4"} />
            <span className={cx("min-w-0 flex-1 truncate", changed ? "font-medium text-success" : "text-fg-2")}>{e.name}</span>
            {changed && (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" title="Changed by agent">
                <span className="sr-only">Changed by agent</span>
              </span>
            )}
            {!isDir && e.size != null && !changed && (
              <span className="shrink-0 text-[11.5px] text-fg-4 tabular">{fmtSize(e.size)}</span>
            )}
          </button>
          {isDir && isOpen && renderTree(full, depth + 1)}
        </div>
      );
    });
  }

  // Agents / Files panel. Rendered as a column on desktop and as a sheet on mobile.
  function renderPanel(onClose: () => void) {
    return (
      <>
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
          <Segmented
            size="sm"
            ariaLabel="Panel view"
            value={panelTab}
            onChange={(v) => {
              if (v === "agents") { setPanelTab("agents"); return; }
              setPanelTab("files");
              if (!filesAgent) { const a = selectedAgent || agentsList.find((x) => x.status === "online"); if (a) openFilesFor(a); }
            }}
            items={[
              { value: "agents", icon: "dns", label: <>Agents <span className="tabular text-fg-4">{agentsList.length}</span></> },
              { value: "files", icon: "folder", label: "Files" },
            ]}
          />
          <IconButton icon="close" label="Close panel" size="sm" onClick={onClose} />
        </div>

        {panelTab === "files" && (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* sub-tabs: Tree | Changes + refresh */}
            <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
              <Segmented
                size="sm"
                ariaLabel="Files view"
                value={filesSubTab}
                onChange={(v) => {
                  if (v === "tree") { setFilesSubTab("tree"); return; }
                  setFilesSubTab("changes"); setChDiff(null); if (chState === "idle") loadChanges();
                }}
                items={[
                  { value: "tree", icon: "account_tree", label: "Tree" },
                  {
                    value: "changes",
                    icon: "difference",
                    label: (
                      <>
                        Changes
                        {chFiles.length > 0 && (
                          <span className="rounded-full bg-primary px-1.5 text-[11px] leading-[18px] text-on-primary tabular">{chFiles.length}</span>
                        )}
                      </>
                    ),
                  },
                ]}
              />
              {filesAgent && (
                <IconButton
                  icon="refresh"
                  label="Refresh"
                  size="sm"
                  className={cx("ml-auto", (fLoading || chLoading) && "[&_svg]:animate-spin")}
                  onClick={() => (filesSubTab === "changes" ? loadChanges() : refreshTree())}
                />
              )}
            </div>

            {filesAgent && (
              <div className="flex shrink-0 items-center gap-2 px-4 pt-2.5 text-[12.5px] text-fg-3">
                <StatusDot tone={filesAgent.status === "online" ? "success" : "neutral"} />
                <span className="min-w-0 truncate" title={filesAgent.workspace}>
                  <span className="font-medium text-fg-2">{filesAgent.name}</span> · {filesAgent.workspace || "~"}
                </span>
              </div>
            )}

            {/* ── Changes sub-tab ── */}
            {filesSubTab === "changes" && (
              <div className="min-h-0 flex-1 overflow-auto">
                {!filesAgent ? (
                  <EmptyState compact icon="dns" title="No agent selected" description="Pick an online agent to see what it changed." />
                ) : chDiff ? (
                  <div className="flex flex-col">
                    <PanelBack label={chDiff.path} onBack={() => setChDiff(null)} />
                    <div className="p-3"><DiffView diff={chDiff.lines} /></div>
                  </div>
                ) : chLoading && chState === "idle" ? (
                  <LoadingState />
                ) : chState === "nogit" ? (
                  <EmptyState compact icon="hide_source" title="Not a git repository" description="There are no changes to track in this workspace." />
                ) : chState === "clean" ? (
                  <EmptyState compact icon="check_circle" title="Working tree clean" description="No uncommitted changes in this workspace." />
                ) : chState === "idle" ? (
                  <EmptyState
                    compact
                    icon="difference"
                    title="Changes not loaded"
                    description="Check the workspace for uncommitted git changes."
                    action={<Button size="sm" variant="secondary" icon="refresh" onClick={loadChanges}>Check for changes</Button>}
                  />
                ) : (
                  <ul className="p-2">
                    {chFiles.map((f) => {
                      const tone = f.status === "added" || f.status === "untracked" ? "text-success"
                        : f.status === "deleted" ? "text-error"
                        : f.status === "renamed" || f.status === "copied" ? "text-info"
                        : "text-warning";
                      const letter = (f.status[0] || "m").toUpperCase();
                      return (
                        <li key={f.path}>
                          <button
                            type="button"
                            onClick={() => viewChange(f)}
                            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-surface-2"
                          >
                            <span className={cx("w-4 shrink-0 text-center text-[12px] font-semibold", tone)} title={f.status}>
                              {letter}<span className="sr-only"> {f.status}</span>
                            </span>
                            <span className="min-w-0 flex-1 truncate text-fg-2" title={f.path}>{f.path}</span>
                            <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium tabular">
                              {f.added ? <span className="text-success">+{f.added}</span> : null}
                              {f.removed ? <span className="text-error">-{f.removed}</span> : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* ── Tree sub-tab: file viewer OR tree ── */}
            {filesSubTab === "tree" && (
              <div className="min-h-0 flex-1 overflow-auto">
                {fView ? (
                  <div className="flex flex-col">
                    <PanelBack label={fView.name} onBack={() => setFView(null)} />
                    <div className="p-3">
                      <CodeBlock code={fView.content} lang={langFromPath(fView.name)} className="!my-0" />
                    </div>
                  </div>
                ) : !filesAgent ? (
                  <EmptyState compact icon="folder_off" title="No workspace open" description="Pick an online agent to browse its files." />
                ) : fLoading && !fTree[""] ? (
                  <LoadingState />
                ) : (fTree[""]?.length ?? 0) === 0 ? (
                  <EmptyState compact icon="folder_open" title="Empty workspace" description="This folder has no files yet." />
                ) : (
                  <div className="p-2">{renderTree("", 0)}</div>
                )}
              </div>
            )}
          </div>
        )}

        {panelTab === "agents" && (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {agentsList.length === 0 ? (
              <EmptyState
                compact
                icon="computer"
                title="No agents connected"
                description="Install the agent on a machine so it can read and edit code there."
                action={<ButtonLink href="/chat/agents" size="sm" variant="secondary" icon="add">Install an agent</ButtonLink>}
              />
            ) : (
              <ul className="flex flex-col gap-2.5">
                {agentsList.map((agent) => {
                  const isSel = selectedAgent?.id === agent.id;
                  const tone = agent.status === "online" ? "success" : agent.status === "pending" ? "warning" : "neutral";
                  return (
                    <li
                      key={agent.id}
                      className={cx(
                        "rounded-2xl border bg-surface p-3 transition-[border-color,box-shadow]",
                        isSel ? "border-line-strong shadow-sm" : "border-line",
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-fg-2">
                          <Icon name={osIcon(agent.os)} size={16} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[14px] font-semibold text-fg">{agent.name || agent.hostname || "Agent"}</span>
                            {isSel && <Badge tone="solid">Active</Badge>}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-3">
                            <StatusDot tone={tone} />
                            <span className="capitalize">{agent.status}</span>
                            {agent.status !== "pending" && <span>· {agentRelTime(agent.last_seen)}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2.5 truncate text-[12.5px] text-fg-3" title={`${agent.os || "Unknown"} · ${agent.workspace || "~"}`}>
                        {osLabel(agent.os)} · {agent.workspace || "~"}
                        {agent.tools && agent.tools.length > 0 && <> · {agent.tools.length} tools</>}
                      </div>
                      <div className="mt-3 flex items-center gap-1">
                        {agent.status === "pending" ? (
                          <Button
                            size="sm"
                            variant="primary"
                            icon="check"
                            className="flex-1"
                            onClick={async () => { try { await agentsApi.approve(agent.id); loadAgents(); toast("Agent approved", "success"); } catch { toast("Approve failed", "error"); } }}
                          >
                            Approve
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant={isSel ? "subtle" : "secondary"}
                            icon={isSel ? "check_circle" : "bolt"}
                            className="flex-1"
                            disabled={agent.status !== "online"}
                            aria-pressed={isSel}
                            title={isSel ? "Stop using this agent" : "Use this agent for the chat"}
                            onClick={() => setSelectedAgent(isSel ? null : agent)}
                          >
                            {isSel ? "Active" : "Use"}
                          </Button>
                        )}
                        <IconButton icon="folder" label="Browse files" size="sm" disabled={agent.status !== "online"} onClick={() => openFilesFor(agent)} />
                        <Link
                          href="/chat/agents"
                          title="Terminal"
                          aria-label="Open terminal"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg"
                        >
                          <Icon name="terminal" size={15} />
                        </Link>
                        <IconButton icon="link_off" label="Disconnect" size="sm" variant="danger-ghost" onClick={() => disconnectAgent(agent.id)} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        <div className="shrink-0 border-t border-line p-3">
          <ButtonLink href="/chat/agents" variant="ghost" size="sm" icon="settings" className="w-full">Manage agents</ButtonLink>
        </div>
      </>
    );
  }

  const showSlashPanel = showSlashCommands && filteredSlash.length > 0;
  // Typing "/" opens both lists; skills then only show when there are some.
  const showSkillsPanel = showSkills && (skillsList.length > 0 || !showSlashPanel);

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <h1 className="hidden min-w-0 truncate text-[15px] font-medium text-fg sm:block">{title || "Agent session"}</h1>
            <span className="hidden shrink-0 md:inline-flex"><Badge icon="terminal">Agent mode</Badge></span>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            {selectedModel && selectedModel !== model && (
              <span className="hidden shrink-0 md:inline-flex"><Badge tone="info">Model override active</Badge></span>
            )}
            <div className="min-w-0">
              <ModelSelector
                value={selectedModel}
                align="end"
                openSignal={modelMenuSignal}
                onChange={(m) => {
                  const prev = model;
                  setSelectedModel(m); setModel(m);
                  conversations.update(id, { model: m }).catch(() => {
                    setSelectedModel(prev); setModel(prev);
                    toast("Couldn't switch model — please retry", "error");
                  });
                }}
              />
            </div>
            <ButtonLink href={`/chat/${id}`} variant="ghost" size="sm" icon="chat" className="shrink-0">
              <span className="sr-only sm:not-sr-only">Chat view</span>
            </ButtonLink>
            {/* Desktop: toggles the panel column. */}
            <span className="hidden shrink-0 lg:inline-flex">
              <Button
                variant={showAgentPanel ? "subtle" : "ghost"}
                size="sm"
                icon="dns"
                aria-pressed={showAgentPanel}
                title="Toggle agents panel"
                onClick={() => setShowAgentPanel(!showAgentPanel)}
              >
                Agents
                {onlineCount > 0 && (
                  <span className="rounded-full bg-success-bg px-1.5 text-[11px] font-semibold leading-[18px] text-success tabular">{onlineCount}</span>
                )}
              </Button>
            </span>
            {/* Mobile and tablet: opens the panel as a sheet. */}
            <span className="relative shrink-0 lg:hidden">
              <IconButton icon="dns" label="Agents and files" size="sm" active={mobilePanel} onClick={() => setMobilePanel(true)} />
              {onlineCount > 0 && (
                <span className="pointer-events-none absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-success ring-2 ring-[var(--panel)]" aria-hidden />
              )}
            </span>
          </div>
        </header>

        {/* Messages */}
        <div className="relative min-h-0 flex-1">
          <div ref={scrollRef} className="h-full overflow-y-auto px-4 sm:px-6">
            <div className="mx-auto w-full max-w-[760px] py-8">
              {loadError && (
                <Notice
                  tone="error"
                  title="This conversation didn't load"
                  action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => window.location.reload()}>Reload</Button>}
                >
                  Check that the gateway is reachable, then reload.
                </Notice>
              )}

              {empty && !loadError && (
                <AgentWelcome
                  agent={selectedAgent}
                  modeLabel={currentMode.label}
                  onPick={pickStarter}
                  onChooseAgent={() => { loadAgents(); setShowAgentPicker(true); }}
                />
              )}

              <div className="flex flex-col gap-8">
                {groups.map((g) => {
                  const first = g.items[0];
                  if (g.role === "user") {
                    const m = first.m;
                    return (
                      <div key={m.id || first.i} className="animate-fade-in">
                        <UserBubble actions={<CopyMessage text={m.content} />}><Markdown text={m.content} /></UserBubble>
                      </div>
                    );
                  }
                  return (
                    <div key={first.m.id || first.i} className="animate-fade-in">
                      <AssistantHeader model={model || undefined} />
                      <div className="flex flex-col gap-4">
                        {g.items.map(({ m, i }) => renderAssistantItem(m, i))}
                      </div>
                    </div>
                  );
                })}

                {/* In-flight turn: live tool calls, a blocking approval, streamed text. */}
                {liveSearch ? (
                  <SearchIndicator phase={searchPhase} results={searchResults} />
                ) : showLive && (
                  <div className="animate-fade-in">
                    <AssistantHeader model={model || undefined} />
                    <div className="flex flex-col gap-3">
                      {streaming && toolCalls.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          {toolCalls.map((tc, i) => <ToolCallBlock key={i} {...tc} isLive />)}
                        </div>
                      )}
                      {/* Blocking approval — the turn is paused until this is answered. */}
                      {pendingPermission && (
                        <PermissionPrompt key={pendingPermission.id} req={pendingPermission} onReply={replyToPermission} />
                      )}
                      {streaming && (streamContent || streamThinking) && (
                        <div>
                          {streamThinking && <ThinkingBlock content={streamThinking} isStreaming={!streamContent} />}
                          {streamContent && (
                            <>
                              <Markdown text={streamContent} streaming />
                              <Caret />
                            </>
                          )}
                        </div>
                      )}
                      {liveTyping && <TypingIndicator label={toolCalls.length > 0 ? "Working" : "Generating"} />}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          {!nearBottom && !empty && (
            <JumpToLatest onClick={() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })} />
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
          <div className="mx-auto w-full max-w-[760px]">
            {/* Research progress */}
            {researchProgress && (
              <div className="mb-3 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs" role="status" aria-live="polite">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2 text-fg-2">
                  <Icon name="science" size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium capitalize text-fg">{researchProgress.status}…</div>
                  <div className="text-[12.5px] text-fg-3">
                    {researchProgress.round > 0 ? `Round ${researchProgress.round} of 5` : "Planning the research"}
                    {researchProgress.sources > 0 && ` · ${researchProgress.sources} sources read`}
                  </div>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3">
                    <div
                      className="h-full rounded-full bg-fg transition-[width] duration-500"
                      style={{ width: `${Math.max(8, Math.min(100, (researchProgress.round / 5) * 100))}%` }}
                    />
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={stop}>Cancel</Button>
              </div>
            )}

            <ComposerShell
              above={
                (showSkillsPanel || showSlashPanel) && (
                  <div className="animate-scale-in absolute bottom-full left-0 right-0 z-20 mb-2 flex max-h-[min(460px,60vh)] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lg">
                    {/* Skills picker */}
                    {showSkillsPanel && (
                      <div className={cx("overflow-y-auto p-1.5", showSlashPanel ? "max-h-[180px] shrink-0 border-b border-line" : "min-h-0")}>
                        <div className="flex items-center justify-between px-2.5 pb-1 pt-1.5">
                          <span className="text-[12.5px] font-medium text-fg-3">Skills</span>
                          {!showSlashPanel && <span className="text-[12px] text-fg-4">Esc to close</span>}
                        </div>
                        {skillsList.length === 0 ? (
                          <p className="px-2.5 py-3 text-[13px] text-fg-3">No skills yet. Create prompt templates on the Skills page.</p>
                        ) : (
                          skillsList.map((skill) => (
                            <button
                              key={skill.id}
                              type="button"
                              onClick={() => insertSkill(skill.content)}
                              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                            >
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-fg-2">
                                <Icon name="psychology" size={15} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13.5px] font-medium text-fg">{skill.name}</span>
                                <span className="block truncate text-[12.5px] text-fg-3">{skill.content.slice(0, 80)}</span>
                              </span>
                              {skill.category && <Badge>{skill.category}</Badge>}
                            </button>
                          ))
                        )}
                      </div>
                    )}

                    {/* Slash command palette */}
                    {showSlashPanel && (
                      <div className="min-h-0 overflow-y-auto p-1.5">
                        <div className="flex items-center justify-between gap-3 px-2.5 pb-1 pt-1.5">
                          <span className="text-[12.5px] font-medium text-fg-3">Commands</span>
                          <span className="hidden text-[12px] text-fg-4 sm:inline">↑ ↓ to move · Tab to complete · Enter to run</span>
                        </div>
                        <div role="listbox" aria-label="Commands">
                          {filteredSlash.map((cmd, i) => (
                            <button
                              key={cmd.name}
                              type="button"
                              role="option"
                              aria-selected={i === slashSelected}
                              ref={(el) => { if (i === slashSelected) el?.scrollIntoView({ block: "nearest" }); }}
                              onClick={() => handleSlashCommand(cmd.name)}
                              onMouseEnter={() => setSlashSelected(i)}
                              className={cx(
                                "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                                i === slashSelected ? "bg-surface-2" : "hover:bg-surface-2",
                              )}
                            >
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-fg-2">
                                <Icon name={cmd.icon} size={15} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-[13.5px] font-medium text-fg">/{cmd.name}</span>
                                <span className="block truncate text-[12.5px] text-fg-3">{cmd.description}</span>
                              </span>
                              {i === slashSelected && <Kbd>Tab</Kbd>}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              }
              toolbar={
                <>
                  <ComposerChip
                    icon="psychology"
                    label="Skills"
                    active={showSkills}
                    title="Skills (prompt templates)"
                    onClick={() => { if (!showSkills) loadSkills(); setShowSkills(!showSkills); }}
                  />
                  <ComposerChip
                    icon="search"
                    label="Search"
                    active={chatMode === "search"}
                    title="Web search mode"
                    onClick={() => setChatMode(chatMode === "search" ? "chat" : "search")}
                  />
                  <ComposerChip
                    icon="travel_explore"
                    label="Research"
                    active={chatMode === "research"}
                    title="Deep research mode"
                    onClick={() => setChatMode(chatMode === "research" ? "chat" : "research")}
                  />

                  {/* Agent selector */}
                  <Popover
                    open={showAgentPicker}
                    onOpenChange={setShowAgentPicker}
                    side="top"
                    align="start"
                    width={290}
                    trigger={(p) => (
                      <button
                        type="button"
                        {...p}
                        onClick={() => { loadAgents(); p.onClick(); }}
                        aria-label={selectedAgent ? `Agent: ${selectedAgent.name}. Change agent` : "Choose an agent"}
                        title={selectedAgent ? `${selectedAgent.name} · ${selectedAgent.workspace}` : "Choose an agent"}
                        className={chipClass(!!selectedAgent)}
                      >
                        {selectedAgent ? <StatusDot tone="success" /> : <Icon name="terminal" size={14} />}
                        <span className="hidden truncate sm:inline">{selectedAgent ? selectedAgent.name : "Agent"}</span>
                        <Icon name="expand_more" size={13} className="text-fg-3" />
                      </button>
                    )}
                  >
                    <MenuItem icon="close" active={!selectedAgent} onClick={() => { setSelectedAgent(null); setShowAgentPicker(false); }}>
                      No agent
                    </MenuItem>
                    <MenuSeparator />
                    <MenuLabel>Online</MenuLabel>
                    {onlineAgents.length === 0 ? (
                      <p className="px-2.5 py-2 text-[13px] text-fg-3">No agents online</p>
                    ) : (
                      onlineAgents.map((agent) => (
                        <MenuItem
                          key={agent.id}
                          icon="computer"
                          active={selectedAgent?.id === agent.id}
                          description={agent.workspace}
                          onClick={() => { setSelectedAgent(agent); setShowAgentPicker(false); }}
                        >
                          {agent.name}
                        </MenuItem>
                      ))
                    )}
                    <MenuSeparator />
                    <MenuItem icon="settings" href="/chat/agents" onClick={() => setShowAgentPicker(false)}>Manage agents</MenuItem>
                  </Popover>

                  {/* Permission mode — only meaningful with an agent attached, so it
                      appears alongside the agent rather than cluttering plain chat. */}
                  {selectedAgent && (
                    <Popover
                      open={showModePicker}
                      onOpenChange={setShowModePicker}
                      side="top"
                      align="start"
                      width={300}
                      trigger={(p) => (
                        <button
                          type="button"
                          {...p}
                          aria-label={`Permission mode: ${currentMode.label}. Change mode`}
                          title={currentMode.hint}
                          className={chipClass(agentMode !== "auto")}
                        >
                          <Icon name={currentMode.icon} size={14} />
                          <span className="hidden sm:inline">{currentMode.label}</span>
                          <Icon name="expand_more" size={13} className="text-fg-3" />
                        </button>
                      )}
                    >
                      <MenuLabel>Permission mode</MenuLabel>
                      {AGENT_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={agentMode === m.id}
                          onClick={() => { changeMode(m.id); setShowModePicker(false); }}
                          className={cx(
                            "flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors",
                            agentMode === m.id ? "bg-surface-2" : "hover:bg-surface-2",
                          )}
                        >
                          <Icon name={m.icon} size={16} className="mt-0.5 text-fg-2" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13.5px] font-medium text-fg">{m.label}</span>
                            <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-3">{m.hint}</span>
                          </span>
                          {agentMode === m.id && <Icon name="check" size={15} className="mt-0.5 text-fg" />}
                        </button>
                      ))}
                    </Popover>
                  )}

                  <div className="flex-1" />
                  {streaming ? (
                    <SendButton mode="stop" onClick={stop} label="Stop the agent (Esc)" />
                  ) : (
                    <SendButton
                      mode="send"
                      onClick={submit}
                      disabled={!input.trim()}
                      icon={chatMode === "research" ? "travel_explore" : chatMode === "search" ? "search" : "arrow_upward"}
                      label={chatMode === "research" ? "Start research" : chatMode === "search" ? "Search the web" : "Send message"}
                    />
                  )}
                </>
              }
            >
              <label htmlFor="agent-composer" className="sr-only">{placeholder}</label>
              <textarea
                id="agent-composer"
                ref={taRef}
                value={input}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  // Show the palette only while typing a single command token (no space yet)
                  if (val.startsWith("/") && !val.includes(" ")) {
                    setShowSlashCommands(true);
                    setSlashFilter(val.slice(1).toLowerCase());
                    setSlashSelected(0);
                  } else {
                    setShowSlashCommands(false);
                  }
                  if (val.endsWith("/")) { loadSkills(); setShowSkills(true); }
                  else if (showSkills && !val.includes("/")) setShowSkills(false);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  // Slash palette keyboard navigation (arrows / tab / enter)
                  if (showSlashCommands && filteredSlash.length > 0) {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setSlashSelected((i) => (i + 1) % filteredSlash.length);
                      return;
                    }
                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setSlashSelected((i) => (i - 1 + filteredSlash.length) % filteredSlash.length);
                      return;
                    }
                    if (e.key === "Tab") {
                      e.preventDefault();
                      completeSlash();
                      return;
                    }
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSlashCommand((filteredSlash[slashSelected] || filteredSlash[0]).name);
                      return;
                    }
                  }
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                  if (e.key === "Escape") { setShowSkills(false); setShowSlashCommands(false); setShowAgentPicker(false); }
                }}
                rows={1}
                disabled={streaming}
                placeholder={placeholder}
                className="block max-h-[200px] w-full resize-none bg-transparent px-5 pb-2 pt-4 text-[15px] leading-relaxed text-fg placeholder:text-fg-4 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
            </ComposerShell>
            <p className="mt-2 hidden text-center text-[12px] text-fg-4 sm:block">
              {chatMode === "search" && <span className="font-medium text-fg-3">Web search is on · </span>}
              {chatMode === "research" && <span className="font-medium text-fg-3">Deep research is on · </span>}
              {streaming
                ? <>Press <Kbd>Esc</Kbd> to stop the agent</>
                : <>Enter to send · Shift + Enter for a new line · Type / for commands</>}
            </p>
          </div>
        </div>
      </div>

      {/* Right panel: agents + workspace files (desktop column) */}
      {showAgentPanel && (
        <aside aria-label="Agents and files" className="hidden w-[300px] shrink-0 flex-col overflow-hidden border-l border-line bg-panel lg:flex">
          {renderPanel(() => setShowAgentPanel(false))}
        </aside>
      )}

      {/* Same panel as a sheet below the lg breakpoint */}
      {mobilePanel && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Agents and files">
          <div className="animate-overlay-in absolute inset-0 bg-[var(--overlay)]" onClick={() => setMobilePanel(false)} aria-hidden />
          <aside className="animate-slide-in-right absolute inset-y-0 right-0 flex w-[min(340px,92vw)] flex-col overflow-hidden border-l border-line bg-panel shadow-lg">
            {renderPanel(() => setMobilePanel(false))}
          </aside>
        </div>
      )}
    </div>
  );
}

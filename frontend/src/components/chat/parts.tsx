"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { providers as providersApi } from "@/lib/api";
import { copyToClipboard } from "@/lib/clipboard";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";
import { LogoMark } from "@/components/logo";
import { Popover, MenuItem, MenuLabel } from "@/components/ui/overlay";
import { Spinner } from "@/components/ui/feedback";

/* ── Reasoning ─────────────────────────────────────────────────────────── */

/** Collapsible model reasoning. While streaming it shows a live, open panel. */
export function ThinkingBlock({ content, isStreaming }: { content: string; isStreaming?: boolean }) {
  const [open, setOpen] = useState(false);
  const started = useRef<number | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (isStreaming && started.current === null) started.current = Date.now();
    if (!isStreaming && started.current !== null && seconds === null) {
      setSeconds(Math.max(1, Math.round((Date.now() - started.current) / 1000)));
    }
  }, [isStreaming, seconds]);

  const words = content.trim() ? content.trim().split(/\s+/).length : 0;
  const label = isStreaming
    ? "Thinking…"
    : seconds !== null
      ? `Thought for ${seconds}s`
      : `Reasoning · ${words.toLocaleString()} words`;
  const expanded = open || isStreaming;

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={expanded}
        className="inline-flex h-8 items-center gap-2 rounded-full border border-line bg-surface px-3 text-[13px] text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg"
      >
        {isStreaming ? <Spinner size={13} /> : <Icon name="lightbulb" size={14} className="text-fg-3" />}
        {label}
        {!isStreaming && <Icon name="expand_more" size={14} className={cx("text-fg-3 transition-transform", open && "rotate-180")} />}
      </button>
      {expanded && (
        <div className="animate-fade-in mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-2xl border border-line bg-surface-2 px-4 py-3 text-[13.5px] leading-relaxed text-fg-3">
          {content}
          {isStreaming && <span className="ml-0.5 inline-block h-3.5 w-[3px] translate-y-0.5 animate-pulse rounded-full bg-fg-3" />}
        </div>
      )}
    </div>
  );
}

/* ── Model selector ────────────────────────────────────────────────────── */

type ProviderModel = { id: string; provider: string; name: string };
// Hide non-chat models (embeddings, OCR, moderation, TTS/transcribe, FIM) from the picker.
const NON_CHAT_MODEL = /embed|moderation|ocr|-tts|transcribe|realtime|-fim/i;

export function useProviderModels() {
  const [models, setModels] = useState<ProviderModel[]>([]);
  useEffect(() => {
    providersApi.allModels()
      .then((list: ProviderModel[]) => setModels(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);
  return models;
}

// Group chat-capable models by provider (local first).
export function groupModels(models: ProviderModel[]) {
  const chat = models.filter((m) => !NON_CHAT_MODEL.test(m.id));
  const byProv = new Map<string, ProviderModel[]>();
  for (const m of chat) {
    if (!byProv.has(m.provider)) byProv.set(m.provider, []);
    byProv.get(m.provider)!.push(m);
  }
  const order = ["local", ...[...byProv.keys()].filter((k) => k !== "local").sort()];
  return order.filter((k) => byProv.has(k)).map((k) => ({
    key: k,
    label: k === "local" ? "Switchboard" : byProv.get(k)![0].name || k,
    items: byProv.get(k)!,
  }));
}

export function ModelSelector({
  value,
  onChange,
  openSignal = 0,
  align = "start",
  side = "bottom",
}: {
  value: string;
  onChange: (model: string) => void;
  openSignal?: number;
  align?: "start" | "end";
  side?: "top" | "bottom";
}) {
  const models = useProviderModels();
  const [open, setOpen] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (openSignal > 0) setOpen(true); }, [openSignal]);

  const groups = groupModels(models);
  if (groups.length === 0) return null;

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align={align}
      side={side}
      width={300}
      trigger={(p) => (
        <button
          type="button"
          {...p}
          aria-label={`Model: ${value || "not selected"}. Change model`}
          className={cx(
            "inline-flex h-9 max-w-[260px] items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition-colors",
            open ? "border-line-strong bg-surface-2 text-fg" : "border-line bg-surface text-fg-2 hover:bg-surface-2 hover:text-fg",
          )}
        >
          <Icon name="model_training" size={15} className="text-fg-3" />
          <span className="truncate">{value || "Select model"}</span>
          <Icon name="expand_more" size={14} className={cx("text-fg-3 transition-transform", open && "rotate-180")} />
        </button>
      )}
    >
      {groups.map((g) => (
        <div key={g.key}>
          <MenuLabel>{g.label}</MenuLabel>
          {g.items.map((m) => (
            <MenuItem key={`${g.key}:${m.id}`} active={m.id === value} onClick={() => { onChange(m.id); setOpen(false); }}>
              {m.id}
            </MenuItem>
          ))}
        </div>
      ))}
    </Popover>
  );
}

/* ── Web search progress ───────────────────────────────────────────────── */

export function SearchIndicator({ phase, results }: { phase: string; results: { title: string; url: string }[] }) {
  const steps: { key: string; icon: IconName; label: string }[] = [
    { key: "searching", icon: "search", label: "Searching the web" },
    { key: "reading", icon: "auto_stories", label: "Reading sources" },
    { key: "answering", icon: "edit_note", label: "Writing answer" },
  ];
  const activeIdx = steps.findIndex((s) => s.key === phase);

  return (
    <div className="animate-fade-in">
      <AssistantHeader label="Web search" />
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <ol className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {steps.map((step, i) => {
            const done = i < activeIdx;
            const active = i === activeIdx;
            return (
              <li key={step.key} className="flex items-center gap-2">
                <span
                  className={cx(
                    "grid h-6 w-6 place-items-center rounded-full",
                    done && "bg-success-bg text-success",
                    active && "bg-primary text-on-primary",
                    !done && !active && "bg-surface-2 text-fg-4",
                  )}
                >
                  {done ? <Icon name="check" size={13} /> : active ? <Spinner size={12} /> : <Icon name={step.icon} size={13} />}
                </span>
                <span className={cx("text-[13px]", active ? "font-medium text-fg" : done ? "text-fg-2" : "text-fg-4")}>
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-[13px] text-fg-3" aria-live="polite">
          {phase === "searching" && "Querying search engines…"}
          {phase === "reading" && `Found ${results.length} source${results.length === 1 ? "" : "s"}`}
          {phase === "answering" && "Writing a response with citations…"}
        </p>
        {results.length > 0 && (
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {results.map((r, i) => (
              <li
                key={i}
                className="animate-fade-in flex min-w-0 items-center gap-2 rounded-xl border border-line bg-surface-2 px-2.5 py-1.5 text-[12.5px]"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-surface text-[12px] font-semibold text-fg-2">{i + 1}</span>
                <span className="truncate text-fg-2">{r.title}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ── Message layout ────────────────────────────────────────────────────── */

export function AssistantHeader({ label = "Switchboard", model, trailing }: { label?: string; model?: string; trailing?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <LogoMark size={22} />
      <span className="text-[13.5px] font-medium text-fg">{label}</span>
      {model && (
        <span className="truncate rounded-full border border-line px-2 py-0.5 text-[12px] text-fg-3">{model}</span>
      )}
      {trailing}
    </div>
  );
}

export function UserBubble({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="group/msg flex flex-col items-end">
      <div className="max-w-[min(85%,640px)] break-words rounded-3xl rounded-br-lg bg-surface-3 px-4 py-2.5 text-[15px] leading-relaxed text-fg">
        {children}
      </div>
      {actions && (
        <div className="mt-1 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/msg:opacity-100 group-focus-within/msg:opacity-100 [@media(hover:none)]:opacity-100">
          {actions}
        </div>
      )}
    </div>
  );
}

/** Small icon action under a message (copy, etc.). */
export function MessageAction({ icon, label, onClick, active }: { icon: IconName; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] transition-colors",
        active ? "text-success" : "text-fg-3 hover:bg-surface-2 hover:text-fg",
      )}
    >
      <Icon name={icon} size={14} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

export function CopyMessage({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <MessageAction
      icon={copied ? "check" : "content_copy"}
      label={copied ? "Copied" : "Copy"}
      active={copied}
      onClick={() => {
        copyToClipboard(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
    />
  );
}

export function TypingIndicator({ label = "Generating" }: { label?: string }) {
  return (
    <div className="animate-fade-in flex items-center gap-2.5 text-[13.5px] text-fg-3" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-fg-3" style={{ animationDelay: `${i * 140}ms` }} />
        ))}
      </span>
      {label}
    </div>
  );
}

/** Streaming caret appended to text that is still being written. */
export function Caret() {
  return <span className="ml-0.5 inline-block h-[1.05em] w-[3px] translate-y-[3px] animate-pulse rounded-full bg-fg" aria-hidden />;
}

/* ── Composer ──────────────────────────────────────────────────────────── */

/** Pill toggle/button used in the composer toolbar. */
/** Shared composer-chip look, also used by menu-button chips on the agent page. */
export const COMPOSER_CHIP = "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors";
export const COMPOSER_CHIP_IDLE = "border-line bg-surface text-fg-2 hover:bg-surface-2 hover:text-fg";

export function ComposerChip({
  icon,
  label,
  active,
  onClick,
  title,
  hideLabelOnMobile = true,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  onClick: () => void;
  title?: string;
  hideLabelOnMobile?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      className={cx(COMPOSER_CHIP, active ? "border-primary bg-primary text-on-primary" : COMPOSER_CHIP_IDLE)}
    >
      <Icon name={icon} size={14} />
      <span className={hideLabelOnMobile ? "hidden sm:inline" : undefined}>{label}</span>
    </button>
  );
}

/** Rounded message box frame: textarea row on top, toolbar below. */
export function ComposerShell({
  children,
  toolbar,
  above,
  className,
}: {
  children: ReactNode;
  toolbar?: ReactNode;
  above?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("relative", className)}>
      {above}
      <div
        className={cx(
          "rounded-[22px] border border-line-strong bg-surface shadow-sm transition-[border-color,box-shadow] duration-150",
          "focus-within:border-[color-mix(in_srgb,var(--fg)_35%,var(--line-strong))] focus-within:shadow-md",
        )}
      >
        {children}
        {toolbar && <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3">{toolbar}</div>}
      </div>
    </div>
  );
}

/** Round send / stop button. */
export function SendButton({
  mode,
  disabled,
  onClick,
  icon,
  label,
}: {
  mode: "send" | "stop";
  disabled?: boolean;
  onClick: () => void;
  icon?: IconName;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label ?? (mode === "stop" ? "Stop generating" : "Send message")}
      title={label ?? (mode === "stop" ? "Stop generating" : "Send message")}
      className={cx(
        "grid h-9 w-9 shrink-0 place-items-center rounded-full transition-[background-color,opacity,transform] duration-150 active:scale-95",
        mode === "stop" ? "bg-fg text-fg-inverse hover:opacity-85" : "bg-primary text-on-primary hover:bg-primary-hover",
        "disabled:bg-surface-3 disabled:text-fg-4 disabled:active:scale-100",
      )}
    >
      {mode === "stop" ? <span className="h-3 w-3 rounded-[3px] bg-current" /> : <Icon name={icon ?? "arrow_upward"} size={17} strokeWidth={2} />}
    </button>
  );
}

/** Auto-grows a textarea to its content (up to maxPx) and shrinks back when cleared. */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string, maxPx = 200) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, maxPx) + "px";
  }, [ref, value, maxPx]);
}

/** Floating "jump to latest" button for a scroll container. */
export function useNearBottom(ref: RefObject<HTMLElement | null>, ready = true, threshold = 160) {
  const [near, setNear] = useState(true);
  useEffect(() => {
    if (!ready) return;
    const el = ref.current;
    if (!el) return;
    const onScroll = () => setNear(el.scrollHeight - el.scrollTop - el.clientHeight < threshold);
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [ref, ready, threshold]);
  return near;
}

export function JumpToLatest({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="animate-fade-in absolute bottom-3 left-1/2 z-10 inline-flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-[13px] font-medium text-fg-2 shadow-md transition-colors hover:text-fg"
    >
      <Icon name="arrow_downward" size={14} />
      Jump to latest
    </button>
  );
}

/** Window event a conversation page fires after a reply, so the sidebar list refreshes. */
export const CONVERSATIONS_CHANGED = "switchboard:conversations-changed";
export function announceConversationsChanged() {
  window.dispatchEvent(new Event(CONVERSATIONS_CHANGED));
}

/** Numbered sources appended to web-search answers ("[n] [title](url)"), for clickable citations. */
export function extractSources(text: string): string[] | undefined {
  const found: string[] = [];
  for (const m of text.matchAll(/^\[(\d{1,2})\]\s+\[[^\]]*\]\((https?:[^)\s]+)\)\s*$/gm)) found[parseInt(m[1], 10) - 1] = m[2];
  return found.length ? found : undefined;
}

/** Assistant messages the pages store for failed replies. */
export const isErrorText = (s: string) => /^(Error: |Research failed: )/.test(s);

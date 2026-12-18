"use client";

import { useEffect, useState } from "react";
import { models as modelsApi } from "@/lib/api";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";
import { LogoMark } from "@/components/logo";
import { StatusDot } from "@/components/ui/surface";

export const PRESETS: { icon: IconName; label: string; desc: string; prompt: string }[] = [
  { icon: "code", label: "Write code", desc: "Draft a script or function from a description", prompt: "Help me write a Python script that " },
  { icon: "school", label: "Explain a concept", desc: "Get a clear explanation with examples", prompt: "Explain how " },
  { icon: "translate", label: "Translate text", desc: "Translate into English, keeping the tone", prompt: "Translate the following to English:\n\n" },
  { icon: "edit_note", label: "Summarize text", desc: "Turn long text into the key points", prompt: "Summarize this:\n\n" },
];

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Working late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/** Live status of the model server, from /v1/models. */
export function useModelStatus() {
  const [state, setState] = useState<{ status: "checking" | "online" | "offline"; models: string[] }>({ status: "checking", models: [] });
  useEffect(() => {
    modelsApi.list()
      .then((res: { data?: { id: string }[] }) => {
        const ids = (res.data || []).map((m) => m.id);
        setState({ status: ids.length ? "online" : "offline", models: ids });
      })
      .catch(() => setState({ status: "offline", models: [] }));
  }, []);
  return state;
}

export function ModelStatusLine({ status, models, className }: { status: "checking" | "online" | "offline"; models: string[]; className?: string }) {
  return (
    <div className={cx("inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[12.5px] text-fg-2", className)} aria-live="polite">
      <StatusDot tone={status === "online" ? "success" : status === "offline" ? "error" : "neutral"} pulse={status === "online"} />
      {status === "checking" && "Checking the model server…"}
      {status === "online" && (models.length === 1 ? <>Connected to <span className="font-medium text-fg">{models[0]}</span></> : `${models.length} models available`)}
      {status === "offline" && "Local model server is offline. Replies will fail until it is back."}
    </div>
  );
}

/** Greeting, model status and starter prompts. `onPick` receives the preset prompt. */
export function ChatWelcome({
  onPick,
  disabled,
  title,
  subtitle = "Ask anything, or start from one of these.",
  compact,
}: {
  onPick: (prompt: string) => void;
  disabled?: boolean;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const { status, models } = useModelStatus();
  return (
    <div className={cx("mx-auto flex w-full max-w-[720px] flex-col items-center text-center", compact ? "py-6" : "py-10")}>
      <div className="relative mb-6 grid place-items-center">
        <div
          className="pointer-events-none absolute h-40 w-40 rounded-full opacity-70 blur-2xl"
          style={{ background: "radial-gradient(closest-side, var(--pastel-peach), var(--pastel-lilac) 55%, transparent)" }}
          aria-hidden
        />
        <LogoMark size={52} className="relative drop-shadow-sm" />
      </div>
      <h1 className="text-[30px] font-semibold leading-tight tracking-tight text-fg sm:text-[36px]">{title ?? `${greeting()}.`}</h1>
      <p className="mt-2 text-[15px] text-fg-3">{subtitle}</p>
      <ModelStatusLine status={status} models={models} className="mt-5" />

      <div className="mt-8 grid w-full grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={disabled}
            onClick={() => onPick(p.prompt)}
            className={cx(
              "group flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-xs",
              "transition-[border-color,box-shadow,transform] duration-150 hover:border-line-strong hover:shadow-sm active:translate-y-px",
              "disabled:opacity-50",
            )}
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-surface-2 text-fg-2 transition-colors group-hover:text-fg">
              <Icon name={p.icon} size={17} />
            </span>
            <span>
              <span className="block text-[14px] font-medium text-fg">{p.label}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-3">{p.desc}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

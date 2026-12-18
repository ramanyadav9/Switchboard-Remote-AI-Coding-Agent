import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={cx("animate-spin shrink-0", className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role="status"
      aria-label="Loading"
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2.5" />
      <path d="M21.5 12A9.5 9.5 0 0 0 12 2.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** Full-area loading state with a short label. */
export function LoadingState({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div className={cx("flex flex-1 items-center justify-center gap-2.5 py-16 text-sm text-fg-3", className)}>
      <Spinner size={16} />
      {label}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} aria-hidden />;
}

export function EmptyState({
  icon = "auto_awesome",
  title,
  description,
  action,
  className,
  compact,
}: {
  icon?: IconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cx("flex flex-col items-center text-center", compact ? "py-8 px-4" : "py-14 px-6", className)}>
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-line bg-surface-2 text-fg-2">
        <Icon name={icon} size={20} />
      </div>
      <h3 className="text-[15px] font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-fg-3">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

type NoticeTone = "info" | "success" | "warning" | "error" | "neutral";
const NOTICE: Record<NoticeTone, { box: string; icon: IconName; iconCls: string }> = {
  info: { box: "bg-info-bg border-[color-mix(in_srgb,var(--info)_18%,transparent)]", icon: "info", iconCls: "text-info" },
  success: { box: "bg-success-bg border-[color-mix(in_srgb,var(--success)_18%,transparent)]", icon: "check_circle", iconCls: "text-success" },
  warning: { box: "bg-warning-bg border-[color-mix(in_srgb,var(--warning)_20%,transparent)]", icon: "warning", iconCls: "text-warning" },
  error: { box: "bg-error-bg border-[color-mix(in_srgb,var(--error)_20%,transparent)]", icon: "error", iconCls: "text-error" },
  neutral: { box: "bg-surface-2 border-line", icon: "info", iconCls: "text-fg-2" },
};

/** Inline message block: explains a state and, where possible, how to act on it. */
export function Notice({
  tone = "neutral",
  title,
  children,
  icon,
  action,
  className,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  icon?: IconName;
  action?: ReactNode;
  className?: string;
}) {
  const t = NOTICE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cx("flex items-start gap-3 rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed", t.box, className)}
    >
      <Icon name={icon ?? t.icon} size={17} className={cx("mt-0.5", t.iconCls)} />
      <div className="min-w-0 flex-1">
        {title && <div className="font-medium text-fg">{title}</div>}
        {children && <div className={cx("text-fg-2", !!title && "mt-0.5")}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

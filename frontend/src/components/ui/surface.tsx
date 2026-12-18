import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";

/** Content card: 20px radius, fine border, barely-there shadow. */
export function Card({
  children,
  className,
  padded = true,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  as?: "div" | "section" | "article";
}) {
  return (
    <Tag className={cx("rounded-2xl border border-line bg-surface shadow-xs", padded && "p-5 sm:p-6", className)}>
      {children}
    </Tag>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  icon,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: IconName;
  className?: string;
}) {
  return (
    <div className={cx("flex items-start justify-between gap-4", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-fg-2">
            <Icon name={icon} size={17} />
          </div>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-snug text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-[13.5px] leading-relaxed text-fg-3">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Page title block used at the top of every workspace page. */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: { label: string; href?: string }[];
  className?: string;
}) {
  return (
    <header className={cx("mb-8", className)}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-3">
          <ol className="flex flex-wrap items-center gap-1 text-[13px] text-fg-3">
            {breadcrumbs.map((b, i) => (
              <li key={i} className="flex items-center gap-1">
                {i > 0 && <Icon name="chevron_right" size={13} className="text-fg-4" />}
                {b.href ? (
                  <Link href={b.href} className="rounded transition-colors hover:text-fg">{b.label}</Link>
                ) : (
                  <span className="text-fg-2" aria-current="page">{b.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-fg sm:text-[30px]">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-fg-3">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

type Tone = "neutral" | "success" | "error" | "warning" | "info" | "solid" | "outline";
const BADGE: Record<Tone, string> = {
  neutral: "bg-surface-2 text-fg-2 border border-line",
  success: "bg-success-bg text-success",
  error: "bg-error-bg text-error",
  warning: "bg-warning-bg text-warning",
  info: "bg-info-bg text-info",
  solid: "bg-primary text-on-primary",
  outline: "border border-line-strong text-fg-2",
};

export function Badge({
  children,
  tone = "neutral",
  icon,
  dot,
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  icon?: IconName;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium",
        BADGE[tone],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

/** Small status lamp. Pair it with text: colour is never the only signal. */
export function StatusDot({ tone = "neutral", pulse, className }: { tone?: "success" | "error" | "warning" | "neutral"; pulse?: boolean; className?: string }) {
  const c = tone === "success" ? "bg-success" : tone === "error" ? "bg-error" : tone === "warning" ? "bg-warning" : "bg-fg-4";
  return (
    <span className={cx("relative inline-flex h-2 w-2 shrink-0", className)} aria-hidden>
      {pulse && <span className={cx("absolute inset-0 animate-ping rounded-full opacity-40", c)} />}
      <span className={cx("relative h-2 w-2 rounded-full", c)} />
    </span>
  );
}

/** Key figure with a label, used on dashboards. */
export function Stat({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: IconName;
  className?: string;
}) {
  return (
    <div className={cx("rounded-2xl border border-line bg-surface p-5 shadow-xs", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-fg-3">{label}</span>
        {icon && <Icon name={icon} size={16} className="text-fg-3" />}
      </div>
      <div className="mt-3 text-[28px] font-semibold leading-none tracking-tight text-fg tabular">{value}</div>
      {hint && <div className="mt-2 text-[12.5px] text-fg-3">{hint}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-surface-2 px-1.5 text-[12px] font-medium text-fg-3">
      {children}
    </kbd>
  );
}

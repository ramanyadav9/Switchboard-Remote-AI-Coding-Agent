import { cx } from "@/lib/cx";

/**
 * Switchboard mark: two jacks joined by a patch cable, the product's core idea
 * (patching people and apps through to models). Monochrome, follows the theme.
 */
export function LogoMark({ size = 28, className, inverted }: { size?: number; className?: string; inverted?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={cx("shrink-0", className)}
      aria-hidden
    >
      <rect width="32" height="32" rx="9" fill={inverted ? "var(--on-primary)" : "var(--primary)"} />
      <path
        d="M9.5 10.5h4.2c3.3 0 3.3 11 6.6 11h2.2"
        fill="none"
        stroke={inverted ? "var(--primary)" : "var(--on-primary)"}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="9" cy="10.5" r="2.6" fill={inverted ? "var(--primary)" : "var(--on-primary)"} />
      <circle cx="23" cy="21.5" r="2.6" fill={inverted ? "var(--primary)" : "var(--on-primary)"} />
    </svg>
  );
}

export function Logo({ size = 28, className, wordmark = true, label = "Switchboard" }: { size?: number; className?: string; wordmark?: boolean; label?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      {wordmark && <span className="text-[17px] font-semibold tracking-tight text-fg">{label}</span>}
    </span>
  );
}

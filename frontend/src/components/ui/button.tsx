"use client";

import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";
import { Spinner } from "./feedback";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "subtle" | "danger" | "danger-ghost";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover shadow-xs",
  secondary: "bg-surface text-fg border border-line-strong hover:bg-surface-2 hover:border-[color-mix(in_srgb,var(--fg)_22%,var(--line-strong))]",
  ghost: "text-fg-2 hover:bg-surface-2 hover:text-fg",
  subtle: "bg-surface-2 text-fg hover:bg-surface-3",
  danger: "bg-error text-on-error hover:opacity-90",
  "danger-ghost": "text-error hover:bg-error-bg",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-[15px] gap-2",
};

const ICON_SIZE: Record<ButtonSize, number> = { sm: 14, md: 16, lg: 18 };

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", extra?: string) {
  return cx(
    "inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap select-none",
    "transition-[background-color,border-color,color,opacity,transform] duration-150 ease-out",
    "active:translate-y-px disabled:opacity-45 disabled:pointer-events-none",
    VARIANT[variant],
    SIZE[size],
    extra,
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  block?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, iconRight, loading, block, className, children, disabled, type = "button", ...rest },
  ref,
) {
  const s = ICON_SIZE[size];
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, cx(block && "w-full", className))}
      {...rest}
    >
      {loading ? <Spinner size={s} /> : icon ? <Icon name={icon} size={s} /> : null}
      {children}
      {iconRight && !loading && <Icon name={iconRight} size={s} />}
    </button>
  );
});

export function ButtonLink({
  href, variant = "secondary", size = "md", icon, iconRight, className, children, external, ...rest
}: {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  className?: string;
  children: ReactNode;
  external?: boolean;
  onClick?: () => void;
}) {
  const s = ICON_SIZE[size];
  const cls = buttonClass(variant, size, className);
  const inner = (
    <>
      {icon && <Icon name={icon} size={s} />}
      {children}
      {iconRight && <Icon name={iconRight} size={s} />}
    </>
  );
  if (external) {
    return <a href={href} className={cls} target="_blank" rel="noopener noreferrer" {...rest}>{inner}</a>;
  }
  return <Link href={href} className={cls} {...rest}>{inner}</Link>;
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
  variant?: "ghost" | "secondary" | "primary" | "subtle" | "danger-ghost";
  size?: "sm" | "md" | "lg";
  active?: boolean;
  iconSize?: number;
};

const ICON_BTN_SIZE = { sm: "h-8 w-8", md: "h-9 w-9", lg: "h-11 w-11" };

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, variant = "ghost", size = "md", active, iconSize, className, type = "button", title, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      aria-pressed={active === undefined ? undefined : active}
      className={cx(
        "inline-flex items-center justify-center rounded-full shrink-0",
        "transition-[background-color,color,border-color,transform] duration-150 ease-out active:scale-95",
        "disabled:opacity-40 disabled:pointer-events-none",
        ICON_BTN_SIZE[size],
        variant === "ghost" && (active ? "bg-surface-3 text-fg" : "text-fg-3 hover:bg-surface-2 hover:text-fg"),
        variant === "subtle" && "bg-surface-2 text-fg-2 hover:bg-surface-3 hover:text-fg",
        variant === "secondary" && "bg-surface border border-line-strong text-fg-2 hover:text-fg hover:bg-surface-2",
        variant === "primary" && "bg-primary text-on-primary hover:bg-primary-hover",
        variant === "danger-ghost" && "text-fg-3 hover:bg-error-bg hover:text-error",
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={iconSize ?? (size === "sm" ? 15 : size === "lg" ? 20 : 17)} />
    </button>
  );
});

"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";

/** Shared control look: 40px height, 12px radius, ink focus ring. */
export const controlClass = cx(
  "w-full rounded-xl border border-line-strong bg-surface text-fg",
  "text-base sm:text-sm placeholder:text-fg-4",
  "transition-[border-color,box-shadow] duration-150",
  "hover:border-[color-mix(in_srgb,var(--fg)_25%,var(--line-strong))]",
  "focus:outline-none focus:border-fg focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--fg)_10%,transparent)]",
  "disabled:opacity-55 disabled:cursor-not-allowed",
  "aria-[invalid=true]:border-error aria-[invalid=true]:focus:shadow-[0_0_0_3px_var(--error-bg)]",
);

type InputProps = InputHTMLAttributes<HTMLInputElement> & { icon?: IconName; trailing?: ReactNode; inputSize?: "sm" | "md" | "lg" };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { icon, trailing, inputSize = "md", className, ...rest },
  ref,
) {
  const h = inputSize === "sm" ? "h-8 text-[13px] sm:text-[13px]" : inputSize === "lg" ? "h-12" : "h-10";
  if (!icon && !trailing) {
    return <input ref={ref} className={cx(controlClass, h, "px-3.5", className)} {...rest} />;
  }
  return (
    <div className="relative">
      {icon && (
        <Icon name={icon} size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
      )}
      <input
        ref={ref}
        className={cx(controlClass, h, icon ? "pl-9" : "pl-3.5", trailing ? "pr-10" : "pr-3.5", className)}
        {...rest}
      />
      {trailing && <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</div>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={cx(controlClass, "min-h-[96px] px-3.5 py-2.5 leading-relaxed", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { selectSize?: "sm" | "md" }>(
  function Select({ className, children, selectSize = "md", ...rest }, ref) {
    return (
      <div className="relative">
        <select
          ref={ref}
          className={cx(controlClass, selectSize === "sm" ? "h-8 text-[13px] sm:text-[13px] pl-3" : "h-10 pl-3.5", "appearance-none pr-9", className)}
          {...rest}
        >
          {children}
        </select>
        <Icon name="expand_more" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-3" />
      </div>
    );
  },
);

/** Label + control + helper/error text, wired with ids for screen readers. */
export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
  htmlFor,
  aside,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode | ((ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode);
  className?: string;
  htmlFor?: string;
  aside?: ReactNode;
}) {
  const auto = useId();
  const id = htmlFor ?? auto;
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      {(label || aside) && (
        <div className="flex items-center justify-between gap-3">
          {label && (
            <label htmlFor={id} className="text-[13px] font-medium text-fg">
              {label}
              {required && <span className="ml-0.5 text-fg-3" aria-hidden>*</span>}
            </label>
          )}
          {aside}
        </div>
      )}
      {typeof children === "function" ? children({ id, describedBy, invalid: !!error }) : children}
      {hint && !error && <p id={hintId} className="text-[12.5px] leading-relaxed text-fg-3">{hint}</p>}
      {error && (
        <p id={errId} role="alert" className="flex items-center gap-1.5 text-[12.5px] text-error">
          <Icon name="error" size={13} />
          {error}
        </p>
      )}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors duration-200",
        checked ? "bg-primary" : "bg-surface-3 border border-line-strong",
        "disabled:opacity-50",
      )}
    >
      <span
        className={cx(
          "inline-block h-[18px] w-[18px] rounded-full shadow-sm transition-transform duration-200 ease-out",
          checked ? "translate-x-[19px] bg-on-primary" : "translate-x-[3px] bg-surface",
        )}
      />
    </button>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cx("flex items-start gap-3", disabled ? "opacity-55" : "cursor-pointer")}>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        className={cx(
          "mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] border transition-colors",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ring)]",
          checked ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface",
        )}
        aria-hidden
      >
        {checked && <Icon name="check" size={12} strokeWidth={2.5} />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-fg">{label}</span>
        {description && <span className="mt-0.5 block text-[12.5px] text-fg-3">{description}</span>}
      </span>
    </label>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";
import { IconButton } from "./button";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useMounted() {
  const [m, setM] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setM(true), []);
  return m;
}

/**
 * Modal dialog: overlay, title/description header, body, right-aligned footer.
 * Escape and overlay click close it unless `dismissible` is false (e.g. while saving).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  icon,
  tone = "default",
  children,
  footer,
  size = "md",
  dismissible = true,
  hideClose,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: IconName;
  tone?: "default" | "danger";
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  dismissible?: boolean;
  hideClose?: boolean;
}) {
  const mounted = useMounted();
  const panelRef = useRef<HTMLDivElement>(null);
  // Latest handlers live in refs so the open/focus effect runs once per opening.
  // Depending on them directly would re-run it on every parent render (callers often
  // pass inline arrows) and pull focus away from whatever the person is typing in.
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  });

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const auto = panel.querySelector<HTMLElement>("[autofocus], [data-autofocus]");
      (auto ?? panel.querySelector<HTMLElement>(FOCUSABLE) ?? panel).focus();
    }, 10);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissibleRef.current) { e.stopPropagation(); onCloseRef.current(); }
      if (e.key === "Tab" && panelRef.current) {
        const els = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (els.length === 0) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open]);

  if (!open || !mounted) return null;
  const width = size === "sm" ? "max-w-[400px]" : size === "lg" ? "max-w-[640px]" : size === "xl" ? "max-w-[820px]" : "max-w-[500px]";

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6">
      <div
        className="animate-overlay-in absolute inset-0 bg-[var(--overlay)] backdrop-blur-[2px]"
        onClick={() => dismissible && onClose()}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        className={cx(
          "animate-scale-in relative flex max-h-[92dvh] w-full flex-col overflow-hidden",
          "rounded-t-3xl border border-line bg-surface shadow-lg sm:rounded-2xl",
          "focus:outline-none",
          width,
        )}
      >
        <div className="flex items-start gap-3 px-6 pt-6">
          {icon && (
            <div
              className={cx(
                "grid h-10 w-10 shrink-0 place-items-center rounded-xl",
                tone === "danger" ? "bg-error-bg text-error" : "border border-line bg-surface-2 text-fg-2",
              )}
            >
              <Icon name={icon} size={18} />
            </div>
          )}
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="text-[17px] font-semibold leading-snug text-fg">{title}</h2>
            {description && <div className="mt-1 text-[13.5px] leading-relaxed text-fg-3">{description}</div>}
          </div>
          {!hideClose && dismissible && <IconButton icon="close" label="Close" size="sm" onClick={onClose} className="-mr-2 -mt-1" />}
        </div>
        {children && <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-5">{children}</div>}
        {footer ? (
          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line bg-surface-2/60 px-6 py-4 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : (
          <div className="h-6" />
        )}
      </div>
    </div>,
    document.body,
  );
}

const MENU_GAP = 8; // between trigger and menu
const VIEWPORT_EDGE = 8; // menus keep this far from the screen edges
const MENU_ITEMS = '[role^="menuitem"]:not([disabled])';

function focusablesIn(el: HTMLElement | null): HTMLElement[] {
  return Array.from(el?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
}

/** False while the element or an ancestor is display:none (e.g. the desktop sidebar on a phone). */
function isRendered(el: HTMLElement | null): boolean {
  return !!el && el.getClientRects().length > 0;
}

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll|hidden)/.test(s.overflowY)) return p;
  }
  return null;
}

/**
 * Anchored popover. Closes on outside click and Escape.
 * `trigger` receives the toggle handler and open state so any element can open it.
 *
 * The menu is portalled to <body> and positioned with `fixed`, so a scrolling or
 * transformed ancestor (the sidebar chat list, for one) can neither clip it nor paint
 * over it. Layer scale: drawer 50 < menu 90 < dialog 100 < toast 200.
 *
 * The same markup can be mounted twice with shared open state (the chat sidebar is rendered
 * in both the desktop column and the mobile drawer, one of them display:none). A copy whose
 * trigger isn't rendered keeps its menu hidden and leaves clicks and keys to the visible one.
 */
export function Popover({
  open,
  onOpenChange,
  trigger,
  children,
  align = "start",
  side = "bottom",
  className,
  width = 240,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  trigger: (p: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "menu" }) => ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  side?: "bottom" | "top";
  className?: string;
  width?: number | "trigger";
}) {
  const mounted = useMounted();
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => { onOpenChangeRef.current = onOpenChange; });

  // Place the menu against the trigger: preferred side if it fits, otherwise the roomier
  // side, height capped to the room there, kept inside the viewport horizontally.
  useLayoutEffect(() => {
    if (!open || !mounted) return;
    const anchor = ref.current;
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const scroller = scrollParent(anchor);
    let frame = 0;

    const place = () => {
      if (!isRendered(anchor)) { menu.style.visibility = "hidden"; return; }
      menu.style.visibility = "";
      const a = anchor.getBoundingClientRect();
      // The trigger scrolled out of its list: a menu left floating would point at nothing.
      if (scroller) {
        const s = scroller.getBoundingClientRect();
        if (a.bottom < s.top || a.top > s.bottom) { onOpenChangeRef.current(false); return; }
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = width === "trigger" ? a.width : Math.min(width, vw - VIEWPORT_EDGE * 2);
      menu.style.width = `${w}px`;
      // Full content height (plus borders), capped the way the class caps it.
      const natural = Math.min(menu.scrollHeight + menu.offsetHeight - menu.clientHeight, 420, vh * 0.7);
      const below = vh - a.bottom - MENU_GAP - VIEWPORT_EDGE;
      const above = a.top - MENU_GAP - VIEWPORT_EDGE;
      const placeBelow = side === "bottom" ? natural <= below || below >= above : !(natural <= above || above >= below);
      const room = Math.max(placeBelow ? below : above, 120);
      menu.style.maxHeight = `min(420px, 70vh, ${room}px)`;
      if (placeBelow) {
        menu.style.top = `${a.bottom + MENU_GAP}px`;
        menu.style.bottom = "auto";
      } else {
        // Anchor the bottom edge so content that loads later grows upward, away from the trigger.
        menu.style.top = "auto";
        menu.style.bottom = `${vh - a.top + MENU_GAP}px`;
      }
      const left = align === "start" ? a.left : a.right - w;
      menu.style.left = `${Math.min(Math.max(left, VIEWPORT_EDGE), vw - w - VIEWPORT_EDGE)}px`;
      menu.dataset.side = placeBelow ? "bottom" : "top";
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
    // Scrolling the menu's own list doesn't move the trigger.
    const onScroll = (e: Event) => { if (!menu.contains(e.target as Node)) schedule(); };

    place();
    const ro = new ResizeObserver(schedule);
    ro.observe(menu);
    ro.observe(anchor);
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [open, mounted, side, align, width]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!isRendered(ref.current)) return;
      const t = e.target as Node;
      if (ref.current?.contains(t) || menuRef.current?.contains(t)) return;
      onOpenChangeRef.current(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isRendered(ref.current)) return;
      const active = document.activeElement;
      if (e.key === "Escape") {
        // Close only the menu, not the mobile drawer or page around it.
        e.stopPropagation();
        onOpenChangeRef.current(false);
        if (menuRef.current?.contains(active) || ref.current?.contains(active)) focusablesIn(ref.current)[0]?.focus();
        return;
      }
      // The menu lives at the end of <body>, so step focus into it from the trigger.
      if (ref.current?.contains(active) && ((e.key === "Tab" && !e.shiftKey) || e.key === "ArrowDown")) {
        const first = menuRef.current?.querySelector<HTMLElement>(MENU_ITEMS) ?? focusablesIn(menuRef.current)[0];
        if (first) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function onMenuKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const active = document.activeElement as HTMLElement | null;
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(MENU_ITEMS) ?? []);
      if (items.length === 0) return;
      e.preventDefault();
      const i = active ? items.indexOf(active) : -1;
      const next =
        e.key === "Home" ? 0
        : e.key === "End" ? items.length - 1
        : e.key === "ArrowDown" ? (i + 1) % items.length
        : (i <= 0 ? items.length - 1 : i - 1);
      items[next].focus();
      return;
    }
    if (e.key === "Tab") {
      // Leaving the first or last control closes the menu and hands focus back to its trigger.
      const els = focusablesIn(menuRef.current);
      const atEdge = e.shiftKey ? active === els[0] : active === els[els.length - 1];
      if (atEdge || els.length === 0) {
        e.preventDefault();
        onOpenChange(false);
        focusablesIn(ref.current)[0]?.focus();
      }
    }
  }

  return (
    <div ref={ref} className="relative">
      {trigger({ onClick: () => onOpenChange(!open), "aria-expanded": open, "aria-haspopup": "menu" })}
      {open && mounted && createPortal(
        <div
          ref={menuRef}
          role="menu"
          onKeyDown={onMenuKeyDown}
          className={cx(
            "animate-scale-in fixed z-[90] max-h-[min(420px,70vh)] overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-lg",
            className,
          )}
        >
          {children}
        </div>,
        document.body,
      )}
    </div>
  );
}

export function MenuItem({
  icon,
  children,
  description,
  onClick,
  href,
  danger,
  active,
  trailing,
}: {
  icon?: IconName;
  children: ReactNode;
  description?: ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  active?: boolean;
  trailing?: ReactNode;
}) {
  const cls = cx(
    "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13.5px] transition-colors",
    danger ? "text-error hover:bg-error-bg" : active ? "bg-surface-2 text-fg" : "text-fg-2 hover:bg-surface-2 hover:text-fg",
  );
  const inner = (
    <>
      {icon && <Icon name={icon} size={16} className={danger ? "" : "text-fg-3"} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {description && <span className="block truncate text-[12px] text-fg-3">{description}</span>}
      </span>
      {active && !trailing && <Icon name="check" size={15} className="text-fg" />}
      {trailing}
    </>
  );
  if (href) return <Link href={href} role="menuitem" className={cls} onClick={onClick}>{inner}</Link>;
  return <button type="button" role="menuitem" className={cls} onClick={onClick}>{inner}</button>;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pb-1 pt-2 text-[12px] font-medium text-fg-3">{children}</div>;
}

export function MenuSeparator() {
  return <div className="my-1.5 h-px bg-line" role="separator" />;
}

/** Segmented control / tabs. */
export function Segmented<T extends string>({
  value,
  onChange,
  items,
  size = "md",
  className,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: ReactNode; icon?: IconName; disabled?: boolean }[];
  size?: "sm" | "md";
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={cx("inline-flex items-center gap-0.5 rounded-full border border-line bg-surface-2 p-1", className)}>
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={it.disabled}
            onClick={() => onChange(it.value)}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-full font-medium transition-[background-color,color,box-shadow] duration-150",
              size === "sm" ? "h-7 px-2.5 text-[12.5px]" : "h-8 px-3.5 text-[13px]",
              active ? "bg-surface text-fg shadow-sm" : "text-fg-3 hover:text-fg",
              "disabled:opacity-40",
            )}
          >
            {it.icon && <Icon name={it.icon} size={14} />}
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

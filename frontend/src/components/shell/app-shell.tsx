"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "@/components/icon";
import { Logo, LogoMark } from "@/components/logo";
import { IconButton } from "@/components/ui/button";
import { Popover, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { ThemeSwitch } from "@/components/theme-toggle";
import { Spinner } from "@/components/ui/feedback";

/**
 * Application frame shared by the chat workspace and the developer dashboard.
 *  - Desktop: sidebar sits on the canvas, the workspace floats as a rounded panel.
 *  - Mobile: full-bleed workspace, top bar, sidebar as a slide-in drawer.
 */
export function AppShell({
  sidebar,
  children,
  drawerOpen,
  onDrawerChange,
  mobileTitle,
  mobileAction,
}: {
  sidebar: ReactNode;
  children: ReactNode;
  drawerOpen: boolean;
  onDrawerChange: (open: boolean) => void;
  mobileTitle?: ReactNode;
  mobileAction?: ReactNode;
}) {
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onDrawerChange(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, onDrawerChange]);

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg">
      <a
        href="#workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[300] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-on-primary"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden w-[272px] shrink-0 flex-col md:flex" aria-label="Sidebar">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="animate-overlay-in absolute inset-0 bg-[var(--overlay)]" onClick={() => onDrawerChange(false)} aria-hidden />
          <aside
            className="animate-slide-in-left absolute inset-y-0 left-0 flex w-[min(300px,86vw)] flex-col bg-canvas shadow-lg"
            aria-label="Sidebar"
          >
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-panel px-2 md:hidden">
          <IconButton icon="menu" label="Open sidebar" onClick={() => onDrawerChange(true)} />
          <div className="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
            {mobileTitle ?? (
              <>
                <LogoMark size={22} />
                <span className="truncate">Switchboard</span>
              </>
            )}
          </div>
          <div className="flex w-9 justify-end">{mobileAction}</div>
        </header>

        <main
          id="workspace"
          className={cx(
            "relative flex min-h-0 flex-1 flex-col overflow-hidden bg-panel",
            "md:my-2 md:mr-2 md:rounded-[24px] md:border md:border-line md:shadow-panel",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

/** Scrollable page body for non-chat pages inside the workspace panel. */
export function PageBody({ children, width = "default", className }: { children: ReactNode; width?: "default" | "wide" | "narrow"; className?: string }) {
  const max = width === "wide" ? "max-w-[1200px]" : width === "narrow" ? "max-w-[760px]" : "max-w-[980px]";
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className={cx("mx-auto w-full px-5 pb-16 pt-8 sm:px-8 md:pt-12 lg:px-12", max, className)}>{children}</div>
    </div>
  );
}

export function SidebarHeader({ href = "/chat", trailing, label }: { href?: string; trailing?: ReactNode; label?: string }) {
  return (
    <div className="flex h-16 shrink-0 items-center justify-between px-5">
      <Link href={href} className="rounded-lg" aria-label="Switchboard home">
        <Logo size={28} label={label} />
      </Link>
      {trailing}
    </div>
  );
}

export function NavSection({ title, children, action, className }: { title?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx("px-3", className)}>
      {(title || action) && (
        <div className="flex h-8 items-center justify-between px-2.5">
          {title && <span className="text-[12.5px] font-medium text-fg-3">{title}</span>}
          {action}
        </div>
      )}
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
  );
}

export function NavItem({
  href,
  icon,
  label,
  active,
  onClick,
  badge,
}: {
  href: string;
  icon: IconName;
  label: string;
  active?: boolean;
  onClick?: () => void;
  badge?: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        className={cx(
          "group flex h-10 items-center gap-3 rounded-full px-3 text-[14px] transition-[background-color,color,box-shadow] duration-150",
          active
            ? "bg-surface font-medium text-fg shadow-sm dark:bg-surface-3 dark:shadow-none"
            : "text-fg-2 hover:bg-[color-mix(in_srgb,var(--surface)_60%,transparent)] hover:text-fg dark:hover:bg-surface-2",
        )}
      >
        <Icon name={icon} size={17} className={active ? "text-fg" : "text-fg-3 group-hover:text-fg-2"} />
        <span className="flex-1 truncate">{label}</span>
        {badge}
      </Link>
    </li>
  );
}

function initials(email?: string) {
  if (!email) return "··";
  const name = email.split("@")[0];
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "··";
}

export function Avatar({ email, size = 32 }: { email?: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-inverse text-[12px] font-semibold text-fg-inverse"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials(email)}
    </span>
  );
}

/** Account card at the foot of the sidebar; opens a menu with account actions. */
export function UserCard({
  email,
  tier,
  children,
  onLogout,
}: {
  email?: string;
  tier?: string;
  children?: ReactNode;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="shrink-0 p-3">
      <Popover
        open={open}
        onOpenChange={setOpen}
        side="top"
        width="trigger"
        trigger={(p) => (
          <button
            type="button"
            {...p}
            className={cx(
              "flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-[background-color,border-color] duration-150",
              open ? "border-line bg-surface shadow-sm dark:bg-surface-2" : "border-transparent hover:border-line hover:bg-[color-mix(in_srgb,var(--surface)_70%,transparent)] dark:hover:bg-surface",
            )}
          >
            <Avatar email={email} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium text-fg">{email ?? "Account"}</span>
              {tier && <span className="block truncate text-[12px] capitalize text-fg-3">{tier} plan</span>}
            </span>
            <Icon name={open ? "expand_more" : "expand_less"} size={15} className="text-fg-3" />
          </button>
        )}
      >
        {children}
        <div className="flex items-center justify-between gap-3 px-2.5 py-2">
          <span className="text-[13px] text-fg-2">Theme</span>
          <ThemeSwitch />
        </div>
        <MenuSeparator />
        <MenuItem icon="logout" danger onClick={() => { setOpen(false); onLogout(); }}>
          Log out
        </MenuItem>
      </Popover>
    </div>
  );
}

/** Full-screen splash while the session is being checked. */
export function ShellLoading({ label = "Opening your workspace…" }: { label?: string }) {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-5 bg-canvas text-fg-3">
      <LogoMark size={40} />
      <div className="flex items-center gap-2.5 text-sm">
        <Spinner size={15} />
        {label}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { cx } from "@/lib/cx";

function useTheme() {
  const [mounted, setMounted] = useState(false);
  const [dark, setDark] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    setDark(document.documentElement.getAttribute("data-theme") !== "light");
  }, []);

  const set = (nextDark: boolean) => {
    const next = nextDark ? "dark" : "light";
    setDark(nextDark);
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch {}
  };
  return { mounted, dark, set };
}

/** Round icon button that flips between light and dark. */
export function ThemeToggle({ className }: { className?: string }) {
  const { mounted, dark, set } = useTheme();
  if (!mounted) return <div className={cx("h-9 w-9", className)} />;
  return (
    <button
      type="button"
      onClick={() => set(!dark)}
      className={cx(
        "grid h-9 w-9 place-items-center rounded-full text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg",
        className,
      )}
      aria-label={`Switch to ${dark ? "light" : "dark"} mode`}
      title={`Switch to ${dark ? "light" : "dark"} mode`}
    >
      <Icon name={dark ? "light_mode" : "dark_mode"} size={17} />
    </button>
  );
}

/** Two-option switch (Light / Dark) for menus and settings. */
export function ThemeSwitch({ className }: { className?: string }) {
  const { mounted, dark, set } = useTheme();
  if (!mounted) return <div className={cx("h-8", className)} />;
  return (
    <div role="radiogroup" aria-label="Theme" className={cx("inline-flex rounded-full border border-line bg-surface-2 p-0.5", className)}>
      {[
        { v: false, label: "Light", icon: "light_mode" },
        { v: true, label: "Dark", icon: "dark_mode" },
      ].map((o) => (
        <button
          key={o.label}
          type="button"
          role="radio"
          aria-checked={dark === o.v}
          onClick={() => set(o.v)}
          className={cx(
            "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium transition-colors",
            dark === o.v ? "bg-surface text-fg shadow-sm" : "text-fg-3 hover:text-fg",
          )}
        >
          <Icon name={o.icon} size={13} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

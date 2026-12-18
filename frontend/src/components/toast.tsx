"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { Icon } from "@/components/icon";
import { cx } from "@/lib/cx";

type ToastType = "success" | "error" | "info";
type Toast = { id: number; message: string; type: ToastType; exiting?: boolean };

const ToastContext = createContext<{
  toast: (message: string, type?: ToastType) => void;
}>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

let nextId = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, exiting: true } : t)));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 200);
  }, []);

  const toast = useCallback((message: string, type: ToastType = "info") => {
    const id = nextId++;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => dismiss(id), type === "error" ? 5000 : 3500);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 left-4 z-[200] flex flex-col items-end gap-2 sm:left-auto"
        aria-live="polite"
        role="status"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-[13.5px] text-fg shadow-lg",
              t.exiting ? "animate-slide-out-right" : "animate-slide-in-right",
            )}
          >
            <span
              className={cx(
                "mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full",
                t.type === "success" && "bg-success-bg text-success",
                t.type === "error" && "bg-error-bg text-error",
                t.type === "info" && "bg-surface-2 text-fg-2",
              )}
            >
              <Icon name={t.type === "success" ? "check" : t.type === "error" ? "error" : "info"} size={13} strokeWidth={2.25} />
            </span>
            <span className="min-w-0 flex-1 leading-relaxed">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="-mr-1 grid h-6 w-6 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg"
              aria-label="Dismiss notification"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

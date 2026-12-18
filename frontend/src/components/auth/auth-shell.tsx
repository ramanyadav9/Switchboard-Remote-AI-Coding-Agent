"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Logo, LogoMark } from "@/components/logo";
import { StatusDot } from "@/components/ui/surface";
import { ThemeToggle } from "@/components/theme-toggle";
import { GatewayIllustration } from "./gateway-illustration";

/** Real gateway health (public /health endpoint), shown instead of a hardcoded status. */
function useGatewayHealth() {
  const [state, setState] = useState<"checking" | "online" | "offline">("checking");
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || ""}/health`)
      .then((r) => setState(r.ok ? "online" : "offline"))
      .catch(() => setState("offline"));
  }, []);
  return state;
}

/**
 * Split authentication layout: form on the left, a dark brand panel on the right.
 * The panel is pinned to the dark palette (data-theme="dark") in both themes.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  const health = useGatewayHealth();
  return (
    <div className="flex min-h-dvh bg-canvas text-fg">
      <div className="flex min-h-dvh w-full flex-col lg:w-[46%] lg:min-w-[460px]">
        <header className="flex items-center justify-between px-6 pt-6 sm:px-10">
          <Link href="/" className="rounded-lg" aria-label="Switchboard home">
            <Logo size={30} />
          </Link>
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-center px-6 py-10 sm:px-10">
          <div className="mx-auto w-full max-w-[380px]">{children}</div>
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-3 px-6 pb-6 text-[12.5px] text-fg-3 sm:px-10">
          <span className="inline-flex items-center gap-2">
            <StatusDot tone={health === "online" ? "success" : health === "offline" ? "error" : "neutral"} />
            {health === "checking" ? "Checking gateway…" : health === "online" ? "Gateway online" : "Gateway unreachable"}
          </span>
          <span>Self-hosted. Your data is stored on this server.</span>
        </footer>
      </div>

      <aside
        data-theme="dark"
        className="relative hidden flex-1 p-3 lg:flex"
        aria-label="About Switchboard"
      >
        <div className="relative flex w-full flex-col overflow-hidden rounded-[32px] border border-[#1f1f22] bg-[#060607] text-fg">
          <div className="flex items-center gap-2.5 px-10 pt-10">
            <LogoMark size={26} />
            <span className="text-[15px] font-medium text-fg-2">Switchboard</span>
          </div>

          <div className="flex flex-1 items-center justify-center px-8 py-6">
            <GatewayIllustration className="w-full max-w-[560px]" />
          </div>

          <div className="px-10 pb-10">
            <h2 className="max-w-[16ch] text-[34px] font-semibold leading-[1.1] tracking-tight text-fg xl:text-[40px]">
              Your AI workspace, on your own hardware.
            </h2>
            <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-fg-3">
              Chat with your models, let a coding agent work on your machines, run sourced research and serve an
              OpenAI-compatible API, all from one gateway inside your network.
            </p>
            <dl className="mt-8 grid max-w-[560px] grid-cols-3 gap-px overflow-hidden rounded-2xl border border-line bg-line">
              {[
                ["Private", "Stored on your servers"],
                ["Agent", "Edits code on your machines"],
                ["Compatible", "Drop-in OpenAI API"],
              ].map(([t, d]) => (
                <div key={t} className="bg-[#0d0d0f] px-4 py-3.5">
                  <dt className="text-[13.5px] font-medium text-fg">{t}</dt>
                  <dd className="mt-0.5 text-[12.5px] leading-snug text-fg-3">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </aside>

      <style>{`@media (prefers-reduced-motion: reduce){.gateway-signal{display:none}}`}</style>
    </div>
  );
}

/** Heading block at the top of an auth form. */
export function AuthHeading({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-fg">{title}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-fg-3">{description}</p>
    </div>
  );
}

/** Turns API error text into something a person can act on. */
export function friendlyAuthError(message: string, fallback: string) {
  if (!message || message.includes("[object Object]")) return "Check the email address. It must look like name@company.com and use a real domain.";
  if (/incorrect email or password/i.test(message)) return "That email and password don't match. Check both and try again.";
  if (/already registered|already exists/i.test(message)) return "An account with this email already exists. Sign in instead.";
  if (/failed to fetch|networkerror/i.test(message)) return "Can't reach the gateway. Check your connection and try again.";
  return message || fallback;
}

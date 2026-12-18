"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { cx } from "@/lib/cx";
import { Badge, PageHeader } from "@/components/ui/surface";
import { Notice } from "@/components/ui/feedback";
import { CodeBlock } from "@/components/code-block";

const navSections = [
  {
    title: "Getting started",
    items: [
      { label: "Introduction", href: "#introduction" },
      { label: "Authentication", href: "#authentication" },
    ],
  },
  {
    title: "API reference",
    items: [
      { label: "Chat Completions", href: "#chat-completions" },
      { label: "Transcription", href: "#transcription" },
    ],
  },
];

const SECTION_IDS = navSections.flatMap((s) => s.items.map((i) => i.href.slice(1)));

const AUTH_HEADER = "Authorization: Bearer <SWITCHBOARD_API_KEY>";

const CHAT_CURL = `curl https://your-server/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer $SWITCHBOARD_API_KEY" \\
  -d '{
    "model": "your-model",
    "messages": [
      {
        "role": "system",
        "content": "You are a helpful assistant."
      },
      {
        "role": "user",
        "content": "Hello!"
      }
    ]
  }'`;

/** Highlights the section nearest the top of the viewport. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const visible = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.set(e.target.id, e.boundingClientRect.top);
          else visible.delete(e.target.id);
        }
        const first = ids.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "-15% 0px -60% 0px", threshold: 0 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ids]);
  return [active, setActive] as const;
}

function SectionHeading({ children, method }: { children: ReactNode; method?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <h2 className="text-[22px] font-semibold leading-tight tracking-tight text-fg sm:text-[24px]">{children}</h2>
      {method && <Badge tone="solid">{method}</Badge>}
    </div>
  );
}

function Endpoint({ method, path }: { method: string; path: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5">
      <Badge tone="solid">{method}</Badge>
      <code className="min-w-0 truncate text-[14px] font-medium text-fg">{path}</code>
    </div>
  );
}

export default function DocsPage() {
  const [active, setActive] = useActiveSection(SECTION_IDS);

  const navList = (compact?: boolean) =>
    navSections.map((section) => (
      <div key={section.title} className={compact ? "contents" : "mb-6 last:mb-0"}>
        {!compact && <h3 className="mb-2 px-3 text-[12.5px] font-medium text-fg-3">{section.title}</h3>}
        <ul className={compact ? "contents" : "flex flex-col gap-0.5"}>
          {section.items.map((item) => {
            const on = active === item.href.slice(1);
            return (
              <li key={item.label}>
                <a
                  href={item.href}
                  onClick={() => setActive(item.href.slice(1))}
                  aria-current={on ? "location" : undefined}
                  className={cx(
                    "block whitespace-nowrap text-[14px] transition-colors",
                    compact
                      ? cx("rounded-full border px-3 py-1.5", on ? "border-line-strong bg-surface text-fg" : "border-line text-fg-3 hover:text-fg")
                      : cx("rounded-lg px-3 py-1.5", on ? "bg-surface-2 font-medium text-fg" : "text-fg-3 hover:bg-surface-2 hover:text-fg"),
                  )}
                >
                  {item.label}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    ));

  return (
    <div>
      <PageHeader
        title="API Documentation"
        description="Everything you need to call Switchboard from your own code."
      />

      {/* Mobile / tablet: section chips */}
      <nav aria-label="On this page" className="-mx-1 mb-8 flex flex-wrap gap-2 px-1 lg:hidden">
        {navList(true)}
      </nav>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12">
        {/* Desktop: sticky section nav */}
        <aside className="hidden lg:block">
          <nav aria-label="On this page" className="sticky top-0 -mx-3">
            {navList()}
          </nav>
        </aside>

        <article className="min-w-0 max-w-[780px]">
          {/* Introduction */}
          <section id="introduction" className="scroll-mt-6">
            <Notice tone="info" icon="lightbulb">
              Switchboard speaks OpenAI&apos;s API format — point your existing SDK at it and go.
              You can seamlessly route traffic without rewriting your application logic.
            </Notice>
          </section>

          <hr className="my-10 border-line" />

          {/* Authentication */}
          <section id="authentication" className="scroll-mt-6">
            <SectionHeading>Authentication</SectionHeading>
            <div className="space-y-3 text-[15px] leading-relaxed text-fg-2">
              <p>
                Switchboard uses API keys to authenticate requests. You can view and manage your
                API keys in the Dashboard.
              </p>
              <p>
                Your API keys carry many privileges, so be sure to keep them secure! Do not share
                your secret API keys in publicly accessible areas such as GitHub, client-side code,
                and so forth.
              </p>
            </div>
            <CodeBlock code={AUTH_HEADER} lang="http" title="Authorization header" lineNumbers={false} className="mt-5" />
          </section>

          <hr className="my-10 border-line" />

          {/* Chat Completions */}
          <section id="chat-completions" className="scroll-mt-6">
            <SectionHeading method="POST">Chat Completions</SectionHeading>
            <p className="text-[15px] leading-relaxed text-fg-2">
              Given a list of messages comprising a conversation, the model will return a response.
              This endpoint routes seamlessly to your configured models based on your active routing rules.
            </p>
            <div className="mt-5 space-y-3">
              <Endpoint method="POST" path="/v1/chat/completions" />
              <CodeBlock code={CHAT_CURL} lang="curl" title="Example request" className="mb-0 mt-0" />
            </div>
          </section>

          <hr className="my-10 border-line" />

          {/* Transcription */}
          <section id="transcription" className="scroll-mt-6">
            <SectionHeading method="POST">Transcription</SectionHeading>
            <p className="text-[15px] leading-relaxed text-fg-2">
              Transcribes audio into the input language. Supports routing to Whisper and other
              compatible transcription models.
            </p>
            <div className="mt-5">
              <Endpoint method="POST" path="/v1/audio/transcriptions" />
            </div>
            <a
              href="#"
              className="mt-5 inline-flex items-center gap-1.5 rounded text-[14px] font-medium text-fg underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-fg"
            >
              Read full transcription guide
              <Icon name="arrow_forward" size={14} />
            </a>
          </section>
        </article>
      </div>
    </div>
  );
}

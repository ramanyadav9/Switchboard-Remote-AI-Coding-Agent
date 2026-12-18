import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo, LogoMark } from "@/components/logo";
import { Icon, type IconName } from "@/components/icon";
import { ButtonLink } from "@/components/ui/button";
import { CodeBlock } from "@/components/code-block";
import { GatewayIllustration } from "@/components/auth/gateway-illustration";

const API_SNIPPET = `from openai import OpenAI

client = OpenAI(
    base_url="https://your-server/v1",
    api_key="sk-...",
)

reply = client.chat.completions.create(
    model="your-model",
    messages=[{"role": "user", "content": "Hello!"}],
)
print(reply.choices[0].message.content)`;

const AGENT_SNIPPET = `pip install switchboard-agent
switchboard-agent connect https://your-server --key sk-...
switchboard-agent run --dir ~/projects/app`;

const DIFF_SNIPPET = `- const total = items.reduce((a, b) => a + b.price, 0)
+ const total = items.reduce((a, b) => a + b.price * b.qty, 0)
  return formatCurrency(total)`;

const capabilities: { icon: IconName; title: string; desc: string }[] = [
  { icon: "chat", title: "Chat", desc: "Streaming replies, visible reasoning, markdown and code, and history kept on your server." },
  { icon: "terminal", title: "Coding agent", desc: "Reads, edits and runs code on machines you approve, with a diff for every change." },
  { icon: "science", title: "Research", desc: "Searches the web, reads sources and writes a cited report you can export." },
  { icon: "code", title: "OpenAI-compatible API", desc: "Point existing SDK code at your server by changing the base URL and key." },
  { icon: "vpn_key", title: "Keys and usage", desc: "Per-key model access and rate limits, with request and token usage per day." },
  { icon: "graphic_eq", title: "Speech-to-text", desc: "Live and batch transcription with SenseVoice and Whisper, when enabled on your server." },
];

const stack = [
  { name: "Gateway", detail: "One public port. Routes the web app, API and websockets.", icon: "dns" as IconName },
  { name: "Backend", detail: "Accounts, keys, conversations, agent sessions, research jobs.", icon: "hub" as IconName },
  { name: "Your models", detail: "vLLM on your GPU, plus any providers you connect.", icon: "memory" as IconName },
  { name: "Data", detail: "PostgreSQL and Redis on the same private network.", icon: "database" as IconName },
];

export default function Landing() {
  return (
    <div className="min-h-dvh bg-canvas text-fg">
      {/* ── Nav ───────────────────────────────────────────── */}
      <header className="t-nav sticky top-0 z-50 border-b-0 bg-[color-mix(in_srgb,var(--canvas)_82%,transparent)]">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" className="rounded-lg" aria-label="Switchboard home">
            <Logo size={28} />
          </Link>
          <nav className="hidden items-center gap-1 text-[14px] md:flex" aria-label="Sections">
            {[
              ["#product", "Product"],
              ["#agent", "Coding agent"],
              ["#api", "API"],
              ["#private", "Privacy"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-3.5 py-2 text-fg-2 transition-colors hover:bg-surface hover:text-fg">
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <ButtonLink href="/login" variant="ghost" size="sm" className="sm:h-10 sm:px-4 sm:text-sm">Sign in</ButtonLink>
            <ButtonLink href="/signup" variant="primary" size="sm" className="sm:h-10 sm:px-4 sm:text-sm">Get started</ButtonLink>
          </div>
        </div>
      </header>

      <main>
        {/* ── Hero ────────────────────────────────────────── */}
        <section className="px-5 pb-16 pt-10 sm:px-8 lg:pb-24 lg:pt-16">
          <div className="mx-auto grid max-w-[1200px] items-center gap-12 lg:grid-cols-[1fr_1.05fr]">
            <div>
              <h1 className="max-w-[14ch] text-[42px] font-semibold leading-[1.04] tracking-[-0.03em] text-fg sm:text-[56px] lg:text-[64px]">
                Your AI workspace, on your own hardware.
              </h1>
              <p className="mt-6 max-w-[54ch] text-[17px] leading-relaxed text-fg-2">
                Switchboard runs your models on your own GPU and gives your team a chat workspace, a coding agent
                that works on their machines, cited research and an OpenAI-compatible API. Conversations and code are stored on your servers.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <ButtonLink href="/chat" variant="primary" size="lg" icon="chat">Start chatting</ButtonLink>
                <ButtonLink href="/dashboard" variant="secondary" size="lg" icon="terminal">API dashboard</ButtonLink>
              </div>
              <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-fg-3">
                {["Self-hosted", "Works with the OpenAI SDK", "Bring your own provider keys"].map((t) => (
                  <li key={t} className="inline-flex items-center gap-2">
                    <Icon name="check" size={15} className="text-fg" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>

            <div data-theme="dark" className="relative overflow-hidden rounded-[32px] border border-[#1f1f22] bg-[#060607] p-4 shadow-lg sm:p-8">
              <GatewayIllustration className="w-full" />
            </div>
          </div>
        </section>

        {/* ── Product ─────────────────────────────────────── */}
        <section id="product" className="scroll-mt-20 px-5 py-16 sm:px-8 lg:py-24">
          <div className="mx-auto max-w-[1200px]">
            <div className="max-w-[640px]">
              <h2 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">One gateway, every way you use AI.</h2>
              <p className="mt-4 text-[16px] leading-relaxed text-fg-3">
                People chat and research in the browser. Developers call the same models through the API. The coding
                agent works where the code lives.
              </p>
            </div>
            <div className="mt-12 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
              {capabilities.map((c) => (
                <div key={c.title} className="bg-surface p-7">
                  <div className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface-2 text-fg-2">
                    <Icon name={c.icon} size={18} />
                  </div>
                  <h3 className="mt-5 text-[16px] font-semibold text-fg">{c.title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-fg-3">{c.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Coding agent ────────────────────────────────── */}
        <section id="agent" className="scroll-mt-20 px-5 py-16 sm:px-8 lg:py-24">
          <div className="mx-auto grid max-w-[1200px] items-start gap-12 rounded-[32px] border border-line bg-panel p-6 shadow-panel sm:p-10 lg:grid-cols-[0.9fr_1.1fr] lg:p-14">
            <div>
              <h2 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">An agent that works on your machines.</h2>
              <p className="mt-4 max-w-[48ch] text-[16px] leading-relaxed text-fg-3">
                Install a small agent on a laptop, dev box or server. The model gets file and shell tools that run
                there, and you see every step in the browser.
              </p>
              <ol className="mt-10 space-y-6">
                {[
                  ["Install and connect", "One command on Linux, macOS or Windows. The agent dials out to your gateway."],
                  ["Approve the device", "Nothing runs until you approve it. Choose Auto, Manual or Read-only per chat."],
                  ["Review every change", "Commands and edits appear as they happen, with diffs and a live file tree."],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-4">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-[14px] font-semibold text-on-primary">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="text-[16px] font-semibold text-fg">{t}</h3>
                      <p className="mt-1 text-[14px] leading-relaxed text-fg-3">{d}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="min-w-0">
              <CodeBlock code={AGENT_SNIPPET} lang="bash" title="Terminal" lineNumbers={false} className="!mt-0" />
              <div className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-xs">
                <div className="flex items-center gap-2.5 text-[13.5px]">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-surface-2 text-fg-2"><Icon name="edit_document" size={14} /></span>
                  <span className="font-medium text-fg">Edited src/cart/total.ts</span>
                  <span className="ml-auto text-[12.5px] text-fg-3 tabular">+1 −1</span>
                </div>
                <CodeBlock code={DIFF_SNIPPET} lang="diff" title="Diff" lineNumbers={false} className="!mb-0" />
                <div className="mt-3 flex items-center gap-2.5 text-[13.5px]">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-success-bg text-success"><Icon name="check" size={14} /></span>
                  <span className="text-fg">npm test</span>
                  <span className="ml-auto text-[12.5px] text-fg-3">12 passed</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── API ─────────────────────────────────────────── */}
        <section id="api" className="scroll-mt-20 px-5 py-16 sm:px-8 lg:py-24">
          <div className="mx-auto grid max-w-[1200px] items-center gap-12 lg:grid-cols-2">
            <div className="order-2 min-w-0 lg:order-1">
              <CodeBlock code={API_SNIPPET} lang="python" title="app.py" className="!my-0 shadow-sm" />
            </div>
            <div className="order-1 lg:order-2">
              <h2 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">Keep your code. Change the base URL.</h2>
              <p className="mt-4 max-w-[48ch] text-[16px] leading-relaxed text-fg-3">
                Chat completions, transcription and real-time streaming speak the OpenAI API. Issue a key per app,
                limit which models it can use, and watch usage in the dashboard.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <ButtonLink href="/dashboard/docs" variant="secondary" icon="description">Read the API docs</ButtonLink>
                <ButtonLink href="/dashboard/keys" variant="ghost" icon="vpn_key">Create an API key</ButtonLink>
              </div>
            </div>
          </div>
        </section>

        {/* ── Privacy / architecture ──────────────────────── */}
        <section id="private" className="scroll-mt-20 px-5 py-16 sm:px-8 lg:py-24">
          <div data-theme="dark" className="mx-auto max-w-[1200px] rounded-[32px] border border-[#1f1f22] bg-[#060607] p-6 text-fg sm:p-10 lg:p-14">
            <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
              <div>
                <h2 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">One port in. Your data stays put.</h2>
                <p className="mt-4 max-w-[44ch] text-[16px] leading-relaxed text-fg-3">
                  Everything runs inside your network behind a single gateway port. Conversations, code and keys are
                  stored on your own infrastructure. Requests go out only to providers and search you turn on.
                </p>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {stack.map((s) => (
                  <li key={s.name} className="rounded-2xl border border-line bg-surface p-5">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-3 text-fg-2"><Icon name={s.icon} size={17} /></span>
                    <h3 className="mt-4 text-[15px] font-semibold text-fg">{s.name}</h3>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-fg-3">{s.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ── CTA ─────────────────────────────────────────── */}
        <section className="px-5 pb-24 pt-8 sm:px-8">
          <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-8 border-t border-line pt-14 md:flex-row md:items-end">
            <div>
              <h2 className="text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">Open your workspace.</h2>
              <p className="mt-3 text-[16px] text-fg-3">Create an account to start chatting, or sign in to continue.</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/signup" variant="primary" size="lg">Create account</ButtonLink>
              <ButtonLink href="/login" variant="secondary" size="lg">Sign in</ButtonLink>
            </div>
          </div>
        </section>
      </main>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer className="border-t border-line px-5 py-8 sm:px-8">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-[14px] text-fg-3">
            <LogoMark size={22} />
            Switchboard. Self-hosted AI workspace.
          </div>
          <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px]" aria-label="Footer">
            <Link href="/chat" className="t-link">Chat</Link>
            <Link href="/dashboard" className="t-link">Dashboard</Link>
            <Link href="/dashboard/docs" className="t-link">API docs</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

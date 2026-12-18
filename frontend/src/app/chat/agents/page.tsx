"use client";

import { useEffect, useState, useCallback, useRef, type ReactNode } from "react";
import { agents, keys } from "@/lib/api";
import { useToast } from "@/components/toast";
import { copyToClipboard } from "@/lib/clipboard";
import { Icon, osIcon } from "@/components/icon";
import { cx } from "@/lib/cx";
import { CodeBlock } from "@/components/code-block";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader, StatusDot } from "@/components/ui/surface";
import { Dialog } from "@/components/ui/overlay";
import { EmptyState, LoadingState, Notice, Spinner } from "@/components/ui/feedback";
import { serverDate } from "@/lib/time";

type Agent = {
  id: string;
  name: string;
  hostname: string;
  os: string;
  workspace: string;
  status: "pending" | "online" | "offline";
  tools?: string[];
  last_seen?: string;
  created_at: string;
};

type CommandEntry = {
  command: string;
  output: string;
  exit_code: number;
};

type FileEntry = {
  name: string;
  type: "file" | "directory";
  size?: number;
};

function relativeTime(iso?: string): string {
  if (!iso) return "Never";
  const diff = Date.now() - serverDate(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return serverDate(iso).toLocaleDateString();
}

function formatSize(size: number): string {
  return size < 1024
    ? `${size} B`
    : size < 1048576
    ? `${(size / 1024).toFixed(1)} KB`
    : `${(size / 1048576).toFixed(1)} MB`;
}

function fileLang(name: string | null): string {
  const m = (name || "").match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toLowerCase() : "";
}

/* ---------- presentational helpers ---------- */

function MachineTile({ muted, os }: { muted?: boolean; os?: string | null }) {
  return (
    <span
      className={cx(
        "grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface-2",
        muted ? "text-fg-3" : "text-fg-2",
      )}
    >
      <Icon name={osIcon(os)} size={18} />
    </span>
  );
}

/** One line of agent facts separated by small dots. */
function MetaLine({ items }: { items: ReactNode[] }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-fg-3">
      {items.map((item, i) => (
        <span key={i} className="inline-flex min-w-0 items-center gap-2">
          {i > 0 && <span className="h-1 w-1 shrink-0 rounded-full bg-line-strong" aria-hidden />}
          <span className="min-w-0 break-all">{item}</span>
        </span>
      ))}
    </div>
  );
}

function GroupHeader({
  title,
  count,
  tone,
}: {
  title: string;
  count: number;
  tone: "warning" | "success" | "neutral";
}) {
  return (
    <div className="flex items-center gap-2.5 border-b border-line px-5 py-4 sm:px-6">
      <StatusDot tone={tone} pulse={tone === "success"} />
      <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
      <Badge tone={tone}>{count}</Badge>
    </div>
  );
}

/** Install command: shows the masked command, copies the full one. */
function CommandBox({
  label,
  command,
  copied,
  onCopy,
}: {
  label: string;
  command: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="code-surface overflow-hidden rounded-xl">
      <div className="flex h-10 items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-head)] pl-4 pr-1.5">
        <span className="truncate text-[13px] font-medium text-fg-2">{label}</span>
        <button
          type="button"
          onClick={onCopy}
          className={cx(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors",
            copied ? "text-success" : "text-fg-2 hover:bg-surface-3 hover:text-fg",
          )}
        >
          <Icon name={copied ? "check" : "content_copy"} size={14} />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3 text-[13.5px] leading-[1.7]">
        <code>{command}</code>
      </pre>
    </div>
  );
}

export default function AgentsPage() {
  const [agentList, setAgentList] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [apiKeyLoading, setApiKeyLoading] = useState(true);
  const [copiedInstall, setCopiedInstall] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [approvedToken, setApprovedToken] = useState<{ agentName: string; token: string } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Confirmation dialog for reject / disconnect (replaces window.confirm)
  const [confirmAction, setConfirmAction] = useState<{ kind: "reject" | "disconnect"; agent: Agent } | null>(null);
  const [confirming, setConfirming] = useState(false);

  // Terminal state per agent
  const [terminalAgentId, setTerminalAgentId] = useState<string | null>(null);
  const [terminalInput, setTerminalInput] = useState("");
  const [terminalHistory, setTerminalHistory] = useState<Record<string, CommandEntry[]>>({});
  const [terminalRunning, setTerminalRunning] = useState(false);
  const terminalInputRef = useRef<HTMLInputElement>(null);
  const terminalOutputRef = useRef<HTMLDivElement>(null);

  // File browser state per agent
  const [fileAgentId, setFileAgentId] = useState<string | null>(null);
  const [filePath, setFilePath] = useState<string[]>([]);
  const [fileEntries, setFileEntries] = useState<FileEntry[]>([]);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [fileContentName, setFileContentName] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  const { toast } = useToast();

  const loadAgents = useCallback(() => {
    agents
      .list()
      .then((data: Agent[]) => setAgentList(Array.isArray(data) ? data : []))
      .catch(() => toast("Failed to load agents", "error"))
      .finally(() => setLoading(false));
  }, [toast]);

  const loadApiKey = useCallback(() => {
    // Auto-provision (get-or-create) the user's retrievable agent key, so the install
    // command is ready with the key baked in — no manual key creation or pasting.
    keys
      .agentKey()
      .then((data: { key?: string }) => setApiKey(data?.key || null))
      .catch(() => setApiKey(null))
      .finally(() => setApiKeyLoading(false));
  }, []);

  useEffect(() => {
    loadAgents();
    loadApiKey();
  }, [loadAgents, loadApiKey]);

  // Auto-refresh every 10 seconds
  useEffect(() => {
    const interval = setInterval(loadAgents, 10000);
    return () => clearInterval(interval);
  }, [loadAgents]);

  async function handleApprove(agent: Agent) {
    try {
      const result = await agents.approve(agent.id);
      if (result.device_token) {
        setApprovedToken({ agentName: agent.name || agent.hostname, token: result.device_token });
      }
      toast("Device approved", "success");
      loadAgents();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to approve agent", "error");
    }
  }

  // Confirmation happens in the dialog below before these run.
  async function handleReject(id: string) {
    try {
      await agents.disconnect(id);
      toast("Device rejected", "success");
      loadAgents();
    } catch {
      toast("Failed to reject device", "error");
    }
  }

  async function handleDisconnect(id: string) {
    try {
      await agents.disconnect(id);
      toast("Agent disconnected", "success");
      if (terminalAgentId === id) setTerminalAgentId(null);
      if (fileAgentId === id) setFileAgentId(null);
      loadAgents();
    } catch {
      toast("Failed to disconnect agent", "error");
    }
  }

  async function runConfirmedAction() {
    if (!confirmAction) return;
    setConfirming(true);
    try {
      if (confirmAction.kind === "reject") await handleReject(confirmAction.agent.id);
      else await handleDisconnect(confirmAction.agent.id);
    } finally {
      setConfirming(false);
      setConfirmAction(null);
    }
  }

  // Terminal
  function toggleTerminal(agentId: string) {
    if (terminalAgentId === agentId) {
      setTerminalAgentId(null);
    } else {
      setTerminalAgentId(agentId);
      setFileAgentId(null);
      setFileContent(null);
      setFileContentName(null);
      setTimeout(() => terminalInputRef.current?.focus(), 100);
    }
  }

  async function handleTerminalSubmit(agentId: string, e: React.FormEvent) {
    e.preventDefault();
    const cmd = terminalInput.trim();
    if (!cmd || terminalRunning) return;
    setTerminalRunning(true);
    setTerminalInput("");
    try {
      const result = await agents.exec(agentId, "bash", { command: cmd });
      const entry: CommandEntry = {
        command: cmd,
        output: result.output || result.stdout || "",
        exit_code: result.exit_code ?? result.returncode ?? 0,
      };
      setTerminalHistory((prev) => ({
        ...prev,
        [agentId]: [...(prev[agentId] || []), entry],
      }));
      setTimeout(() => terminalOutputRef.current?.scrollTo(0, terminalOutputRef.current.scrollHeight), 50);
    } catch (err: unknown) {
      const entry: CommandEntry = {
        command: cmd,
        output: err instanceof Error ? err.message : "Command failed",
        exit_code: 1,
      };
      setTerminalHistory((prev) => ({
        ...prev,
        [agentId]: [...(prev[agentId] || []), entry],
      }));
    } finally {
      setTerminalRunning(false);
      terminalInputRef.current?.focus();
    }
  }

  // File browser
  async function openFileBrowser(agentId: string) {
    if (fileAgentId === agentId) {
      setFileAgentId(null);
      return;
    }
    setFileAgentId(agentId);
    setTerminalAgentId(null);
    setFilePath([]);
    setFileContent(null);
    setFileContentName(null);
    setFileLoading(true);
    try {
      const result = await agents.exec(agentId, "ls", {});
      setFileEntries(Array.isArray(result.entries) ? result.entries : Array.isArray(result) ? result : []);
    } catch {
      toast("Failed to list files", "error");
      setFileEntries([]);
    } finally {
      setFileLoading(false);
    }
  }

  async function navigateDir(agentId: string, dirName: string) {
    const newPath = [...filePath, dirName];
    setFileLoading(true);
    setFileContent(null);
    setFileContentName(null);
    try {
      const result = await agents.exec(agentId, "ls", { path: newPath.join("/") });
      setFileEntries(Array.isArray(result.entries) ? result.entries : Array.isArray(result) ? result : []);
      setFilePath(newPath);
    } catch {
      toast("Failed to list directory", "error");
    } finally {
      setFileLoading(false);
    }
  }

  async function navigateToBreadcrumb(agentId: string, index: number) {
    const newPath = filePath.slice(0, index);
    setFileLoading(true);
    setFileContent(null);
    setFileContentName(null);
    try {
      const pathStr = newPath.length > 0 ? newPath.join("/") : undefined;
      const result = await agents.exec(agentId, "ls", pathStr ? { path: pathStr } : {});
      setFileEntries(Array.isArray(result.entries) ? result.entries : Array.isArray(result) ? result : []);
      setFilePath(newPath);
    } catch {
      toast("Failed to navigate", "error");
    } finally {
      setFileLoading(false);
    }
  }

  async function openFile(agentId: string, fileName: string) {
    setFileLoading(true);
    try {
      const fullPath = [...filePath, fileName].join("/");
      const result = await agents.exec(agentId, "read_file", { path: fullPath });
      setFileContent(result.content || result.text || JSON.stringify(result, null, 2));
      setFileContentName(fileName);
    } catch {
      toast("Failed to read file", "error");
    } finally {
      setFileLoading(false);
    }
  }

  function copyText(text: string, setter: (v: boolean) => void) {
    copyToClipboard(text).then((ok) => {
      if (ok) {
        setter(true);
        setTimeout(() => setter(false), 2000);
      } else {
        toast("Failed to copy", "error");
      }
    });
  }

  const pendingAgents = agentList.filter((a) => a.status === "pending");
  const onlineAgents = agentList.filter((a) => a.status === "online");
  const offlineAgents = agentList.filter((a) => a.status === "offline");
  const hasAnyAgents = agentList.length > 0;

  const serverUrl = typeof window !== "undefined" ? window.location.origin : "";
  // Full commands (for copy) install AND connect in one shot via the key env var, which
  // both install scripts honor. Masked versions are shown so the key isn't left on screen.
  const fullKey = apiKey || "YOUR_KEY";
  const maskKey = apiKey ? apiKey.slice(0, 7) + "•".repeat(16) : "YOUR_KEY";
  const nixCmd = `curl -fsSL ${serverUrl}/api/install | SWITCHBOARD_KEY=${fullKey} bash`;
  const nixCmdMasked = `curl -fsSL ${serverUrl}/api/install | SWITCHBOARD_KEY=${maskKey} bash`;
  const winCmd = `$env:SWITCHBOARD_KEY="${fullKey}"; irm ${serverUrl}/api/install.ps1 | iex`;
  const winCmdMasked = `$env:SWITCHBOARD_KEY="${maskKey}"; irm ${serverUrl}/api/install.ps1 | iex`;

  const confirmName = confirmAction ? confirmAction.agent.name || confirmAction.agent.hostname : "";

  return (
    <>
      <PageHeader
        title="Agents"
        description="Connect your machines, approve them, then run commands and browse files remotely."
      />

      <div className="flex flex-col gap-6">
        {/* Approved token banner */}
        {approvedToken && (
          <Notice
            tone="success"
            title={`Device approved: ${approvedToken.agentName}`}
            action={
              <IconButton icon="close" label="Dismiss" size="sm" onClick={() => setApprovedToken(null)} className="-mr-1.5 -mt-1" />
            }
          >
            Save this device token now. It won&rsquo;t be shown again.
            <div className="code-surface mt-3 flex items-center gap-2 rounded-xl py-1 pl-3.5 pr-1">
              <span className="min-w-0 flex-1 select-all truncate text-[13.5px]">{approvedToken.token}</span>
              <Button
                size="sm"
                variant="ghost"
                icon={copiedToken ? "check" : "content_copy"}
                onClick={() => copyText(approvedToken.token, setCopiedToken)}
              >
                {copiedToken ? "Copied" : "Copy"}
              </Button>
            </div>
          </Notice>
        )}

        {/* Quick install */}
        <section data-install-card className="scroll-mt-6">
          <Card>
            <CardHeader
              icon="download"
              title="Quick install"
              description="One command installs the agent and links it to your account. Your key is already filled in: pick your system, copy and run it."
            />

            <div className="mt-5 flex flex-col gap-4">
              {apiKeyLoading ? (
                <div className="code-surface flex items-center gap-2.5 rounded-xl px-4 py-3.5 text-[13.5px] text-fg-3">
                  <Spinner size={14} />
                  Preparing your install command…
                </div>
              ) : (
                <>
                  <CommandBox
                    label="Linux, macOS, WSL"
                    command={nixCmdMasked}
                    copied={copiedInstall}
                    onCopy={() => { copyText(nixCmd, setCopiedInstall); toast("Install command copied", "success"); }}
                  />

                  <div>
                    <CommandBox
                      label="Windows (PowerShell)"
                      command={winCmdMasked}
                      copied={copiedKey}
                      onCopy={() => { copyText(winCmd, setCopiedKey); toast("Install command copied", "success"); }}
                    />
                    <p className="mt-2 text-[13px] text-fg-3">
                      Run it in <span className="font-medium text-fg-2">PowerShell</span>, not cmd.exe. Requires Python 3.
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 border-t border-line pt-4 text-[13.5px] leading-relaxed text-fg-2">
                    <p>
                      Then start it with{" "}
                      <code className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[13px] text-fg">
                        switchboard-agent run
                      </code>{" "}
                      and approve the device below. One click and you&rsquo;re set.
                    </p>
                    <p className="flex items-center gap-1.5 text-[13px] text-success">
                      <Icon name="lock" size={14} />
                      Your key is hidden here but included when you copy.
                    </p>
                  </div>
                </>
              )}

              {false && (
                <div className="flex flex-wrap items-center gap-3">
                  <ButtonLink href="/dashboard/keys" variant="ghost" size="sm" icon="add">
                    Create an API key first
                  </ButtonLink>
                </div>
              )}
            </div>
          </Card>
        </section>

        {/* Loading */}
        {loading && (
          <Card padded={false}>
            <LoadingState label="Loading agents…" />
          </Card>
        )}

        {/* Empty state */}
        {!loading && !hasAnyAgents && (
          <Card padded={false}>
            <EmptyState
              icon="computer"
              title="No agents connected"
              description="Install the Switchboard agent on any machine to get started."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon="arrow_upward"
                  onClick={() => {
                    const card = document.querySelector("[data-install-card]");
                    card?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Show install steps
                </Button>
              }
            />
          </Card>
        )}

        {/* Pending approval */}
        {pendingAgents.length > 0 && (
          <Card as="section" padded={false} className="overflow-hidden">
            <GroupHeader title="Pending approval" count={pendingAgents.length} tone="warning" />
            <ul className="divide-y divide-line">
              {pendingAgents.map((agent) => (
                <li
                  key={agent.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-surface-2 sm:flex-row sm:items-center sm:px-6"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <MachineTile os={agent.os} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[15px] font-semibold text-fg">{agent.name || agent.hostname}</span>
                        <Badge tone="warning">New device</Badge>
                      </div>
                      <MetaLine items={[agent.os || "Unknown OS", agent.workspace || "~"]} />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 pl-[52px] sm:pl-0">
                    <Button size="sm" variant="primary" icon="check" onClick={() => handleApprove(agent)}>
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger-ghost"
                      icon="close"
                      onClick={() => setConfirmAction({ kind: "reject", agent })}
                    >
                      Reject
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* Online agents */}
        {onlineAgents.length > 0 && (
          <Card as="section" padded={false} className="overflow-hidden">
            <GroupHeader title="Online" count={onlineAgents.length} tone="success" />
            <ul className="divide-y divide-line">
              {onlineAgents.map((agent) => {
                const name = agent.name || agent.hostname;
                const terminalOpen = terminalAgentId === agent.id;
                const filesOpen = fileAgentId === agent.id;
                const history = terminalHistory[agent.id] || [];
                return (
                  <li key={agent.id}>
                    <div
                      className={cx(
                        "flex flex-col gap-3 px-5 py-4 transition-colors sm:px-6 lg:flex-row lg:items-center",
                        !(terminalOpen || filesOpen) && "hover:bg-surface-2",
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <MachineTile os={agent.os} />
                        <div className="min-w-0">
                          <span className="block truncate text-[15px] font-semibold text-fg">{name}</span>
                          <MetaLine
                            items={[
                              agent.os || "Unknown",
                              agent.workspace || "~",
                              ...(agent.tools && agent.tools.length > 0 ? [`${agent.tools.length} tools`] : []),
                              `Connected ${relativeTime(agent.last_seen)}`,
                            ]}
                          />
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-[52px] lg:pl-0">
                        <Button
                          size="sm"
                          variant={terminalOpen ? "primary" : "secondary"}
                          icon="terminal"
                          aria-pressed={terminalOpen}
                          onClick={() => toggleTerminal(agent.id)}
                        >
                          Terminal
                        </Button>
                        <Button
                          size="sm"
                          variant={filesOpen ? "primary" : "secondary"}
                          icon="folder"
                          aria-pressed={filesOpen}
                          onClick={() => openFileBrowser(agent.id)}
                        >
                          Files
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-ghost"
                          icon="link_off"
                          onClick={() => setConfirmAction({ kind: "disconnect", agent })}
                        >
                          Disconnect
                        </Button>
                      </div>
                    </div>

                    {/* Terminal panel */}
                    {terminalOpen && (
                      <div className="px-5 pb-5 sm:px-6">
                        <div className="code-surface overflow-hidden rounded-xl">
                          <div className="flex h-10 items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-head)] pl-4 pr-1">
                            <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-fg-2">
                              <Icon name="terminal" size={14} />
                              <span className="truncate">Terminal · {name}</span>
                            </span>
                            <IconButton icon="close" label="Close terminal" size="sm" onClick={() => setTerminalAgentId(null)} />
                          </div>
                          <div
                            ref={terminalOutputRef}
                            className="max-h-[360px] min-h-[120px] overflow-y-auto px-4 py-3 text-[13.5px] leading-[1.6]"
                            aria-live="polite"
                          >
                            {history.length === 0 && (
                              <p className="text-[13px] text-fg-3">
                                Type a command below and press Enter to run it on the remote agent.
                              </p>
                            )}
                            {history.map((entry, idx) => (
                              <div key={idx} className="mb-3 last:mb-0">
                                <div className="flex items-start gap-2">
                                  <span className="select-none text-success" aria-hidden>$</span>
                                  <span className="min-w-0 break-all">{entry.command}</span>
                                </div>
                                {entry.output && (
                                  <pre className="mt-0.5 whitespace-pre-wrap break-all text-[13px] text-fg-2">{entry.output}</pre>
                                )}
                                {entry.exit_code !== 0 && (
                                  <div className="mt-1 text-[12px] text-error">Exit code {entry.exit_code}</div>
                                )}
                              </div>
                            ))}
                            {terminalRunning && (
                              <div className="mt-2 flex items-center gap-2 text-[13px] text-fg-3">
                                <Spinner size={13} />
                                Running…
                              </div>
                            )}
                          </div>
                          <form
                            onSubmit={(e) => handleTerminalSubmit(agent.id, e)}
                            className="flex items-center gap-2 border-t border-[var(--code-border)] pl-4 pr-1"
                          >
                            <span className="select-none text-[14px] text-success" aria-hidden>$</span>
                            <input
                              ref={terminalInputRef}
                              value={terminalInput}
                              onChange={(e) => setTerminalInput(e.target.value)}
                              className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-4 disabled:opacity-60 sm:text-[14px]"
                              placeholder="Enter command"
                              aria-label={`Command to run on ${name}`}
                              disabled={terminalRunning}
                              autoComplete="off"
                              spellCheck={false}
                            />
                            <IconButton
                              type="submit"
                              icon="send"
                              label="Run command"
                              disabled={terminalRunning || !terminalInput.trim()}
                            />
                          </form>
                        </div>
                      </div>
                    )}

                    {/* File browser panel */}
                    {filesOpen && (
                      <div className="px-5 pb-5 sm:px-6">
                        <div className="overflow-hidden rounded-xl border border-line bg-surface-2">
                          <div className="flex h-10 items-center justify-between gap-2 border-b border-line pl-4 pr-1">
                            <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-fg-2">
                              <Icon name="folder" size={14} />
                              <span className="truncate">Files · {name}</span>
                            </span>
                            <IconButton icon="close" label="Close files" size="sm" onClick={() => setFileAgentId(null)} />
                          </div>

                          {/* Breadcrumbs */}
                          <nav
                            aria-label="Folder path"
                            className="flex items-center gap-0.5 overflow-x-auto border-b border-line px-2 py-1.5 text-[13px]"
                          >
                            <button
                              type="button"
                              onClick={() => navigateToBreadcrumb(agent.id, 0)}
                              className={cx(
                                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 transition-colors hover:bg-surface-3",
                                filePath.length === 0 ? "font-medium text-fg" : "text-fg-2 hover:text-fg",
                              )}
                            >
                              <Icon name="home" size={14} />
                              root
                            </button>
                            {filePath.map((segment, idx) => (
                              <span key={idx} className="flex shrink-0 items-center gap-0.5">
                                <Icon name="chevron_right" size={14} className="text-fg-3" />
                                <button
                                  type="button"
                                  onClick={() => navigateToBreadcrumb(agent.id, idx + 1)}
                                  aria-current={idx === filePath.length - 1 ? "page" : undefined}
                                  className={cx(
                                    "inline-flex h-8 items-center rounded-lg px-2 transition-colors hover:bg-surface-3",
                                    idx === filePath.length - 1 ? "font-medium text-fg" : "text-fg-2 hover:text-fg",
                                  )}
                                >
                                  {segment}
                                </button>
                              </span>
                            ))}
                          </nav>

                          {/* File content / loading / listing */}
                          {fileContent !== null ? (
                            <div className="px-3 pb-3">
                              <CodeBlock
                                code={fileContent}
                                lang={fileLang(fileContentName)}
                                title={fileContentName}
                                maxHeight={400}
                                wrap
                                actions={
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    icon="arrow_back"
                                    onClick={() => {
                                      setFileContent(null);
                                      setFileContentName(null);
                                    }}
                                  >
                                    Back
                                  </Button>
                                }
                              />
                            </div>
                          ) : fileLoading ? (
                            <LoadingState label="Loading…" className="py-10" />
                          ) : (
                            <div className="max-h-[360px] overflow-y-auto">
                              {fileEntries.length === 0 ? (
                                <EmptyState compact icon="folder_off" title="Empty directory" />
                              ) : (
                                fileEntries.map((entry, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() =>
                                      entry.type === "directory"
                                        ? navigateDir(agent.id, entry.name)
                                        : openFile(agent.id, entry.name)
                                    }
                                    className="flex min-h-11 w-full items-center gap-3 border-b border-line px-4 py-2 text-left text-[14px] transition-colors last:border-b-0 hover:bg-surface-3"
                                  >
                                    <Icon
                                      name={entry.type === "directory" ? "folder" : "description"}
                                      size={16}
                                      className={entry.type === "directory" ? "text-fg-2" : "text-fg-3"}
                                    />
                                    <span
                                      className={cx(
                                        "min-w-0 flex-1 truncate",
                                        entry.type === "directory" ? "font-medium text-fg" : "text-fg-2",
                                      )}
                                    >
                                      {entry.name}
                                    </span>
                                    {entry.size !== undefined && (
                                      <span className="shrink-0 text-[12px] text-fg-3 tabular">{formatSize(entry.size)}</span>
                                    )}
                                    {entry.type === "directory" && (
                                      <Icon name="chevron_right" size={14} className="text-fg-3" />
                                    )}
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        {/* Offline agents */}
        {offlineAgents.length > 0 && (
          <Card as="section" padded={false} className="overflow-hidden">
            <GroupHeader title="Offline" count={offlineAgents.length} tone="neutral" />
            <ul className="divide-y divide-line">
              {offlineAgents.map((agent) => (
                <li
                  key={agent.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-surface-2 sm:flex-row sm:items-center sm:px-6"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <MachineTile muted os={agent.os} />
                    <div className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-fg-2">
                        {agent.name || agent.hostname}
                      </span>
                      <MetaLine
                        items={[
                          agent.os || "Unknown",
                          agent.workspace || "~",
                          `Last seen ${relativeTime(agent.last_seen)}`,
                        ]}
                      />
                    </div>
                  </div>
                  <div className="shrink-0 pl-[52px] sm:pl-0">
                    <Button
                      size="sm"
                      variant="danger-ghost"
                      icon="link_off"
                      onClick={() => setConfirmAction({ kind: "disconnect", agent })}
                    >
                      Disconnect
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* Info */}
        {hasAnyAgents && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <CardHeader
                icon="security"
                title="Security"
                description="Every agent must be approved before it can connect. Traffic is encrypted and authenticated with device tokens. Disconnect an agent at any time to revoke its access."
              />
            </Card>
            <Card>
              <CardHeader
                icon="info"
                title="Remote tools"
                description="Online agents expose tools such as a terminal and a file browser, so you can manage machines from Switchboard. Agents reconnect on their own when they come back online."
              />
            </Card>
          </div>
        )}
      </div>

      {/* Reject / disconnect confirmation */}
      <Dialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        dismissible={!confirming}
        size="sm"
        tone="danger"
        icon={confirmAction?.kind === "reject" ? "close" : "link_off"}
        title={confirmAction?.kind === "reject" ? "Reject this device?" : "Disconnect this agent?"}
        description={
          confirmAction?.kind === "reject" ? (
            <>
              <span className="font-medium text-fg">{confirmName}</span> will be rejected and removed.
            </>
          ) : (
            <>
              <span className="font-medium text-fg">{confirmName}</span> will need to be approved again before it can
              reconnect.
            </>
          )
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmAction(null)} disabled={confirming}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={confirmAction?.kind === "reject" ? "close" : "link_off"}
              loading={confirming}
              onClick={runConfirmedAction}
            >
              {confirmAction?.kind === "reject" ? "Reject device" : "Disconnect"}
            </Button>
          </>
        }
      />
    </>
  );
}

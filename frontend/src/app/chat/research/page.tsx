"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { research } from "@/lib/api";
import { useToast } from "@/components/toast";
import { Icon, type IconName } from "@/components/icon";
import { cx } from "@/lib/cx";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/surface";
import { Dialog } from "@/components/ui/overlay";
import { EmptyState, LoadingState, Notice, Spinner } from "@/components/ui/feedback";
import { serverDate } from "@/lib/time";

type ResearchStatus = "planning" | "searching" | "reading" | "analyzing" | "writing" | "done" | "failed" | "cancelled";

type ResearchSource = {
  url: string;
  title?: string;
};

type ResearchTask = {
  id: string;
  query: string;
  status: ResearchStatus;
  round?: number;
  total_rounds?: number;
  sources_count?: number;
  sources?: ResearchSource[];
  report?: string;
  error?: string;
  created_at: string;
};

type BadgeTone = "neutral" | "success" | "error" | "outline";

const STATUS_CONFIG: Record<ResearchStatus, { tone: BadgeTone; icon: IconName; label: string }> = {
  planning:  { tone: "neutral", icon: "edit_note",    label: "Planning" },
  searching: { tone: "neutral", icon: "search",       label: "Searching" },
  reading:   { tone: "neutral", icon: "menu_book",    label: "Reading" },
  analyzing: { tone: "neutral", icon: "psychology",   label: "Analyzing" },
  writing:   { tone: "neutral", icon: "draw",         label: "Writing" },
  done:      { tone: "success", icon: "check_circle", label: "Done" },
  failed:    { tone: "error",   icon: "error",        label: "Failed" },
  cancelled: { tone: "outline", icon: "cancel",       label: "Cancelled" },
};

const ACTIVE_STATUSES: ResearchStatus[] = ["planning", "searching", "reading", "analyzing", "writing"];

function StatusBadge({ status }: { status: ResearchStatus }) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.planning;
  return (
    <Badge tone={config.tone} icon={config.icon}>
      {config.label}
    </Badge>
  );
}

function ProgressBar({ round, totalRounds, status }: { round: number; totalRounds: number; status: ResearchStatus }) {
  const statusOrder: ResearchStatus[] = ["planning", "searching", "reading", "analyzing", "writing"];
  const statusIdx = statusOrder.indexOf(status);
  const stepsInRound = statusOrder.length;
  const completedSteps = Math.max(0, (round - 1) * stepsInRound + (statusIdx >= 0 ? statusIdx + 1 : 0));
  const totalSteps = totalRounds * stepsInRound;
  const pct = totalSteps > 0 ? Math.min(100, Math.round((completedSteps / totalSteps) * 100)) : 0;

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-center justify-between text-[12.5px] text-fg-3">
        <span>Progress</span>
        <span className="font-medium text-fg-2 tabular">{pct}%</span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3"
        role="progressbar"
        aria-label="Research progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ProgressTile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface-2 px-3.5 py-3">
      <dt className="text-[12.5px] text-fg-3">{label}</dt>
      <dd className="mt-0.5 truncate text-[15px] font-semibold text-fg tabular">{value}</dd>
    </div>
  );
}

export default function ResearchPage() {
  const [tasks, setTasks] = useState<ResearchTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [starting, setStarting] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeTask, setActiveTask] = useState<ResearchTask | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const streamAbortRef = useRef<AbortController | null>(null);
  const queryInputRef = useRef<HTMLInputElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResearchTask | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { toast } = useToast();

  const loadTasks = useCallback(() => {
    research
      .list()
      .then((data: ResearchTask[]) => {
        const list = Array.isArray(data) ? data : [];
        setTasks(list);
        // If there's a currently active task, update it
        const running = list.find((t) => ACTIVE_STATUSES.includes(t.status));
        if (running && (!activeTask || activeTask.id === running.id)) {
          setActiveTask(running);
        }
      })
      .catch(() => toast("Failed to load research tasks", "error"))
      .finally(() => setLoading(false));
  }, [toast, activeTask]);

  useEffect(() => {
    loadTasks();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Stream SSE for active research
  useEffect(() => {
    if (!activeTask || !ACTIVE_STATUSES.includes(activeTask.status)) return;

    const controller = new AbortController();
    streamAbortRef.current = controller;

    async function streamEvents() {
      try {
        const res = await research.stream(activeTask!.id);
        if (!res.body) return;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          if (controller.signal.aborted) break;
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data: ")) continue;
            const dataStr = trimmed.slice(6);
            if (dataStr === "[DONE]") break;

            try {
              const data = JSON.parse(dataStr);
              setActiveTask((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  status: data.status || prev.status,
                  round: data.round ?? prev.round,
                  total_rounds: data.total_rounds ?? prev.total_rounds,
                  sources_count: data.sources_count ?? data.sources?.length ?? prev.sources_count,
                  sources: data.sources || prev.sources,
                  report: data.report || prev.report,
                  error: data.error || prev.error,
                };
              });

              if (data.status === "done" || data.status === "failed" || data.status === "cancelled") {
                loadTasks();
              }
            } catch {
              /* skip unparseable lines */
            }
          }
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          // Stream ended or error — refresh the list
          loadTasks();
        }
      }
    }

    streamEvents();

    return () => {
      controller.abort();
    };
  }, [activeTask?.id, activeTask?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim() || starting) return;
    setStarting(true);
    try {
      const result = await research.start(query.trim());
      setQuery("");
      setActiveTask({
        id: result.id,
        query: query.trim(),
        status: "planning",
        round: 1,
        total_rounds: result.total_rounds || 5,
        sources_count: 0,
        created_at: new Date().toISOString(),
      });
      toast("Research started", "success");
      loadTasks();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to start research", "error");
    } finally {
      setStarting(false);
    }
  }

  async function handleCancel(id: string) {
    try {
      await research.cancel(id);
      toast("Research cancelled", "success");
      if (activeTask?.id === id) {
        streamAbortRef.current?.abort();
        setActiveTask((prev) => (prev ? { ...prev, status: "cancelled" } : null));
      }
      loadTasks();
    } catch {
      toast("Failed to cancel research", "error");
    }
  }

  function copyReport(text: string) {
    if (!text) { toast("Nothing to copy", "error"); return; }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2000);
      toast("Report copied", "success");
    } catch {
      toast("Failed to copy", "error");
    }
  }

  async function handleDelete(id: string) {
    try {
      await research.delete(id);
      toast("Research deleted", "success");
      if (activeTask?.id === id) setActiveTask(null);
      if (expandedId === id) setExpandedId(null);
      loadTasks();
    } catch {
      toast("Failed to delete research", "error");
    }
  }

  function downloadPdf(query: string, report: string) {
    if (!report) { toast("No report to download", "error"); return; }

    function md2html(md: string): string {
      let html = md;
      html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_m, lang, code) =>
        `<pre><code>${lang ? `<span style="color:#666;font-size:11px">${lang}</span>\n` : ""}${code.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</code></pre>`
      );
      html = html.replace(/^#### (.+)$/gm, "<h4>$1</h4>");
      html = html.replace(/^### (.+)$/gm, "<h3>$1</h3>");
      html = html.replace(/^## (.+)$/gm, "<h2>$1</h2>");
      html = html.replace(/^# (.+)$/gm, "<h1>$1</h1>");
      html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
      html = html.replace(/`([^`]+)`/g, '<code style="background:#f0f0f0;padding:1px 5px;border-radius:3px;font-size:13px">$1</code>');
      html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" style="color:#4f46e5">$1</a>');
      html = html.replace(/^\d+\.\s+(.+)$/gm, "<li>$1</li>");
      html = html.replace(/^[-*]\s+(.+)$/gm, "<li>$1</li>");
      html = html.replace(/(<li>[\s\S]*?<\/li>)\n?(?=<li>)/g, "$1");
      html = html.replace(/((?:<li>[\s\S]*?<\/li>\s*)+)/g, "<ul>$1</ul>");
      html = html.replace(/^---$/gm, "<hr>");
      const blocks = html.split(/\n\n+/);
      html = blocks.map(b => {
        const t = b.trim();
        if (!t) return "";
        if (/^<[huo]|^<pre|^<hr/i.test(t)) return t;
        return `<p>${t.replace(/\n/g, "<br>")}</p>`;
      }).join("\n");
      return html;
    }

    const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    const safeQuery = query.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const body = md2html(report);

    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Research: ${query.replace(/"/g, "")}</title>
<style>
body{font-family:Georgia,"Times New Roman",serif;max-width:780px;margin:50px auto;padding:0 24px;color:#1a1a1a;line-height:1.8;font-size:15px}
h1{font-size:26px;border-bottom:2px solid #222;padding-bottom:10px;margin-top:32px}
h2{font-size:20px;margin-top:28px;color:#333}
h3{font-size:17px;margin-top:22px;color:#444}
h4{font-size:15px;margin-top:18px;color:#555}
p{margin:10px 0}
ul,ol{padding-left:24px;margin:10px 0}
li{margin:4px 0}
pre{background:#f5f5f5;padding:14px;border-radius:6px;overflow-x:auto;font-size:13px;border:1px solid #e0e0e0}
hr{border:none;border-top:1px solid #ddd;margin:24px 0}
a{color:#4f46e5;text-decoration:none}
a:hover{text-decoration:underline}
strong{color:#111}
.header{border-bottom:1px solid #eee;padding-bottom:16px;margin-bottom:24px}
.meta{color:#777;font-size:13px;line-height:1.6}
.footer{margin-top:40px;padding-top:16px;border-top:1px solid #eee;color:#999;font-size:12px;text-align:center}
@media print{body{margin:0;max-width:100%}a{color:#333}}
</style></head><body>
<div class="header">
<h1 style="border:none;padding:0;margin:0 0 8px 0">Research Report</h1>
<div class="meta">
<strong>Query:</strong> ${safeQuery}<br>
<strong>Date:</strong> ${date}<br>
<strong>Platform:</strong> Switchboard AI Gateway
</div></div>
${body}
<div class="footer">Generated by Switchboard AI Gateway &mdash; ${date}</div>
</body></html>`;

    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `research-${query.slice(0, 40).replace(/[^a-zA-Z0-9]/g, "-")}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast("Downloaded — open in browser and Print → Save as PDF", "success");
  }

  // Combine active task with history, avoiding duplicates
  const sortedTasks = (() => {
    const map = new Map<string, ResearchTask>();
    if (activeTask) map.set(activeTask.id, activeTask);
    for (const t of tasks) {
      if (!map.has(t.id)) map.set(t.id, t);
      else {
        // Merge: keep the more up-to-date version
        const existing = map.get(t.id)!;
        if (t.report && !existing.report) map.set(t.id, { ...existing, ...t });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => serverDate(b.created_at).getTime() - serverDate(a.created_at).getTime()
    );
  })();

  const isActiveRunning = activeTask && ACTIVE_STATUSES.includes(activeTask.status);

  return (
    <>
      <PageHeader
        title="Deep research"
        description="Multi-round research with web search, source analysis and a written report with citations."
      />

      <div className="flex flex-col gap-6">
        {/* Research input */}
        <Card as="section">
          <form onSubmit={handleStart}>
            <Field
              label="Research question"
              hint={
                isActiveRunning
                  ? "A research task is already running. Wait for it to finish or cancel it before starting a new one."
                  : undefined
              }
            >
              {({ id, describedBy }) => (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="min-w-0 flex-1">
                    <Input
                      ref={queryInputRef}
                      id={id}
                      aria-describedby={describedBy}
                      icon="search"
                      inputSize="lg"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="e.g. Compare React Server Components with traditional SSR"
                      disabled={!!isActiveRunning}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    icon="travel_explore"
                    loading={starting}
                    disabled={!query.trim() || starting || !!isActiveRunning}
                  >
                    {starting ? "Starting…" : "Start research"}
                  </Button>
                </div>
              )}
            </Field>
          </form>
        </Card>

        {/* Active research progress */}
        {activeTask && ACTIVE_STATUSES.includes(activeTask.status) && (
          <Card as="section">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-fg-2">
                  <Spinner size={18} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-fg">Researching</h2>
                    <StatusBadge status={activeTask.status} />
                  </div>
                  <p className="mt-1 line-clamp-2 text-[14px] leading-relaxed text-fg-2">
                    &ldquo;{activeTask.query}&rdquo;
                  </p>
                </div>
              </div>
              <div className="pl-[52px] sm:pl-0">
                <Button size="sm" variant="secondary" icon="cancel" onClick={() => handleCancel(activeTask.id)}>
                  Cancel
                </Button>
              </div>
            </div>

            <dl className="mt-5 grid grid-cols-3 gap-2 sm:gap-3" aria-live="polite">
              <ProgressTile
                label="Status"
                value={STATUS_CONFIG[activeTask.status]?.label || activeTask.status}
              />
              <ProgressTile label="Round" value={`${activeTask.round || 1}/${activeTask.total_rounds || 5}`} />
              <ProgressTile label="Sources" value={`${activeTask.sources_count || 0} found`} />
            </dl>

            <div className="mt-5">
              <ProgressBar
                round={activeTask.round || 1}
                totalRounds={activeTask.total_rounds || 5}
                status={activeTask.status}
              />
            </div>
          </Card>
        )}

        {/* Research history */}
        <Card as="section" padded={false} className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <h2 className="text-[15px] font-semibold text-fg">Research history</h2>
            <span className="text-[13px] text-fg-3 tabular">
              {sortedTasks.length} {sortedTasks.length === 1 ? "task" : "tasks"}
            </span>
          </div>

          {loading ? (
            <LoadingState label="Loading research tasks…" />
          ) : sortedTasks.length === 0 ? (
            <EmptyState
              icon="science"
              title="No research yet"
              description="Enter a question above to start your first deep research."
            />
          ) : (
            <ul className="divide-y divide-line">
              {sortedTasks.map((task) => {
                const isExpanded = expandedId === task.id;
                const isRunning = ACTIVE_STATUSES.includes(task.status);
                const displayTask = activeTask?.id === task.id ? activeTask : task;

                const toggleExpanded = async () => {
                  if (isExpanded) { setExpandedId(null); return; }
                  setExpandedId(task.id);
                  if (task.status === "done" && !task.report) {
                    try {
                      const full = await research.get(task.id);
                      setTasks((prev) => prev.map((t) => t.id === task.id ? { ...t, report: full.report, sources: full.sources } : t));
                    } catch { /* ignore */ }
                  }
                };

                return (
                  <li key={task.id}>
                    {/* Task row */}
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      className="flex cursor-pointer items-start gap-3 px-5 py-4 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 sm:px-6"
                      onClick={toggleExpanded}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleExpanded();
                        }
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <StatusBadge status={displayTask.status} />
                          {displayTask.round && displayTask.total_rounds && (
                            <span className="text-[12.5px] text-fg-3 tabular">
                              Round {displayTask.round}/{displayTask.total_rounds}
                            </span>
                          )}
                          {(displayTask.sources_count ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 text-[12.5px] text-fg-3 tabular">
                              <Icon name="link" size={13} />
                              {displayTask.sources_count} sources
                            </span>
                          )}
                        </div>
                        <p className="line-clamp-2 text-[14.5px] leading-snug text-fg">{displayTask.query}</p>
                        <p className="mt-1 text-[12.5px] text-fg-3">
                          {serverDate(displayTask.created_at).toLocaleDateString("en-US", {
                            month: "short",
                            day: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {isRunning && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="cancel"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCancel(task.id);
                            }}
                          >
                            Cancel
                          </Button>
                        )}
                        <span className="grid h-8 w-8 place-items-center text-fg-3">
                          <Icon
                            name="expand_more"
                            size={18}
                            className={cx("transition-transform duration-200", isExpanded && "rotate-180")}
                          />
                        </span>
                      </div>
                    </div>

                    {/* Expanded content */}
                    {isExpanded && (
                      <div className="space-y-5 px-5 pb-5 sm:px-6">
                        {displayTask.error && (
                          <Notice
                            tone="error"
                            title="Research failed"
                            action={
                              !isActiveRunning ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon="edit"
                                  onClick={() => {
                                    setQuery(displayTask.query);
                                    queryInputRef.current?.focus();
                                    queryInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                                  }}
                                >
                                  Edit and retry
                                </Button>
                              ) : undefined
                            }
                          >
                            {displayTask.error}
                          </Notice>
                        )}

                        {/* Running indicator */}
                        {isRunning && activeTask?.id === task.id && (
                          <ProgressBar
                            round={activeTask.round || 1}
                            totalRounds={activeTask.total_rounds || 5}
                            status={activeTask.status}
                          />
                        )}

                        {/* Report */}
                        {displayTask.report && (
                          <div>
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-[14px] font-semibold text-fg">Research report</h3>
                              <div className="flex flex-wrap items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon={copiedReport ? "check" : "content_copy"}
                                  onClick={(e) => { e.stopPropagation(); copyReport(displayTask.report!); }}
                                >
                                  {copiedReport ? "Copied" : "Copy"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon="download"
                                  onClick={(e) => { e.stopPropagation(); downloadPdf(displayTask.query, displayTask.report!); }}
                                >
                                  PDF
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger-ghost"
                                  icon="delete"
                                  onClick={(e) => { e.stopPropagation(); setDeleteTarget(task); }}
                                >
                                  Delete
                                </Button>
                              </div>
                            </div>
                            <div className="overflow-x-auto rounded-xl border border-line bg-panel p-5 sm:p-6">
                              <Markdown text={displayTask.report} sources={displayTask.sources?.map((s) => s.url)} />
                            </div>
                          </div>
                        )}

                        {/* Sources */}
                        {displayTask.sources && displayTask.sources.length > 0 && (
                          <div>
                            <h3 className="mb-2 text-[14px] font-semibold text-fg">
                              Sources <span className="font-normal text-fg-3">({displayTask.sources.length})</span>
                            </h3>
                            <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                              {displayTask.sources.map((src, idx) => (
                                <li key={idx}>
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex min-h-11 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2"
                                  >
                                    <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-md border border-line bg-surface-2 px-1 text-[12px] font-medium text-fg-2 tabular">
                                      {idx + 1}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="block truncate text-[13.5px] font-medium text-fg">
                                        {src.title || src.url}
                                      </span>
                                      {src.title && (
                                        <span className="block truncate text-[12px] text-fg-3">{src.url}</span>
                                      )}
                                    </span>
                                    <Icon name="open_in_new" size={14} className="text-fg-3" />
                                  </a>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        {/* Placeholder while the report is being written */}
                        {isRunning && !displayTask.report && (
                          <div className="flex items-center justify-center gap-2.5 py-6 text-[13.5px] text-fg-3">
                            <Spinner size={15} />
                            Researching. The report will appear here when it&rsquo;s ready.
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Info */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader
              icon="info"
              title="How it works"
              description="Deep research runs several rounds of web search, reads and analyzes the sources, then writes a report with citations. Each round refines the search based on what it found."
            />
          </Card>
          <Card>
            <CardHeader
              icon="tips_and_updates"
              title="Tips for better results"
              description={
                <>
                  Be specific. Add context such as a time period, a domain or comparison criteria, for example
                  &ldquo;Compare PostgreSQL vs MySQL performance for write-heavy workloads in 2024&rdquo;.
                </>
              }
            />
          </Card>
        </div>
      </div>

      {/* Delete confirmation (replaces window.confirm) */}
      <Dialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        dismissible={!deleting}
        size="sm"
        tone="danger"
        icon="delete"
        title="Delete this research?"
        description={
          <>
            The report and sources for <span className="font-medium text-fg">&ldquo;{deleteTarget?.query}&rdquo;</span>{" "}
            will be removed.
          </>
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon="delete"
              loading={deleting}
              onClick={async () => {
                if (!deleteTarget) return;
                setDeleting(true);
                try {
                  await handleDelete(deleteTarget.id);
                } finally {
                  setDeleting(false);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete research
            </Button>
          </>
        }
      />
    </>
  );
}

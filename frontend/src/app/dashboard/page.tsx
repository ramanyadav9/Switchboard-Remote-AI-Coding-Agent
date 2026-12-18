"use client";

import { useEffect, useState, useCallback } from "react";
import { keys, usage } from "@/lib/api";
import { Icon } from "@/components/icon";
import { cx } from "@/lib/cx";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader, Stat, StatusDot } from "@/components/ui/surface";
import { Segmented } from "@/components/ui/overlay";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { serverDate } from "@/lib/time";

type DailyUsage = { date: string; requests: number; tokens: number };
type UsageStats = {
  requests_today: number;
  requests_yesterday: number;
  tokens_today: number;
  tokens_yesterday: number;
  daily: DailyUsage[];
};
type RecentReq = {
  method: string;
  path: string;
  status_code: number;
  latency_ms: number;
  created_at: string;
};
type ServiceStatus = {
  name: string;
  status: "operational" | "degraded" | "down";
  latency_ms: number | null;
};

/** Day-over-day change. Direction only: more usage is neither good nor bad. */
function pctChange(today: number, yesterday: number): { text: string; dir: "up" | "down" | "flat" } {
  if (yesterday === 0 && today === 0) return { text: "—", dir: "flat" };
  if (yesterday === 0) return { text: "+100%", dir: "up" };
  const pct = Math.round(((today - yesterday) / yesterday) * 100);
  if (pct > 0) return { text: `+${pct}%`, dir: "up" };
  if (pct < 0) return { text: `${pct}%`, dir: "down" };
  return { text: "0%", dir: "flat" };
}

function formatNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return n.toLocaleString();
}

const RANGE_DAYS: Record<string, number> = { "7D": 7, "30D": 30, "90D": 90 };

function buildChartPath(daily: DailyUsage[], width: number, height: number): { line: string; area: string; points: { x: number; y: number; val: number }[] } {
  if (daily.length === 0) return { line: "", area: "", points: [] };
  const maxVal = Math.max(...daily.map((d) => d.requests), 1);
  const points = daily.map((d, i) => ({
    x: daily.length === 1 ? width / 2 : (i / (daily.length - 1)) * width,
    y: height - (d.requests / maxVal) * height,
    val: d.requests,
  }));
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  return { line, area, points };
}

function shortDate(iso: string) {
  const d = serverDate(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function ChangeHint({ change, loading }: { change: { text: string; dir: "up" | "down" | "flat" }; loading: boolean }) {
  if (loading) return <span className="text-fg-4">Comparing with yesterday…</span>;
  if (change.text === "—") return <span>No activity yesterday or today</span>;
  return (
    <span className="inline-flex items-center gap-1">
      {change.dir !== "flat" && <Icon name={change.dir === "up" ? "arrow_upward" : "arrow_downward"} size={12} className="text-fg-2" />}
      <span className="font-medium text-fg-2 tabular">{change.text}</span>
      <span>vs yesterday</span>
    </span>
  );
}

const STATUS_TONE: Record<string, "success" | "warning" | "error" | "neutral"> = {
  operational: "success",
  degraded: "warning",
  down: "error",
};

export default function DashboardPage() {
  const [keyList, setKeyList] = useState<{ id: string; status: string }[]>([]);
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [recent, setRecent] = useState<RecentReq[]>([]);
  const [services, setServices] = useState<ServiceStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [chartRange, setChartRange] = useState<"7D" | "30D" | "90D">("30D");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const fetchData = useCallback((range: string) => {
    const days = RANGE_DAYS[range] ?? 30;
    Promise.all([
      keys.list().catch(() => []),
      usage.stats(days).catch(() => null),
      usage.recent(10).catch(() => []),
      usage.status().catch(() => ({ services: [] })),
    ]).then(([k, s, r, st]) => {
      setKeyList(k);
      setStats(s);
      setRecent(r);
      setServices(st.services ?? []);
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(chartRange); }, [chartRange, fetchData]);

  const activeKeys = keyList.filter((k) => k.status === "active").length;
  const reqChange = stats ? pctChange(stats.requests_today, stats.requests_yesterday) : { text: "—", dir: "flat" as const };
  const tokChange = stats ? pctChange(stats.tokens_today, stats.tokens_yesterday) : { text: "—", dir: "flat" as const };

  const chartW = 100;
  const chartH = 100;
  const chart = stats ? buildChartPath(stats.daily, chartW, chartH) : { line: "", area: "", points: [] };
  const maxChartVal = stats?.daily?.length ? Math.max(...stats.daily.map((d) => d.requests), 1) : 10000;
  const daily = stats?.daily ?? [];
  const rangeDays = chartRange === "7D" ? "7" : chartRange === "30D" ? "30" : "90";

  // Overall system state, derived from the individual services.
  const overall: { label: string; tone: "success" | "warning" | "error" | "neutral" } =
    services.length === 0
      ? { label: "Unknown", tone: "neutral" }
      : services.some((s) => s.status === "down")
        ? { label: "Outage", tone: "error" }
        : services.some((s) => s.status === "degraded")
          ? { label: "Degraded", tone: "warning" }
          : { label: "Operational", tone: "success" };
  const upCount = services.filter((s) => s.status === "operational").length;

  const hovered = hoverIdx !== null ? daily[hoverIdx] : null;
  const hoveredPt = hoverIdx !== null ? chart.points[hoverIdx] : null;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Overview of your API usage and performance."
        actions={
          <>
            <ButtonLink href="/dashboard/docs" variant="secondary" icon="description">API docs</ButtonLink>
            <ButtonLink href="/dashboard/keys" variant="primary" icon="vpn_key">Manage keys</ButtonLink>
          </>
        }
      />

      <div className="flex flex-col gap-6">
      {/* KPI row */}
      <section aria-label="Key figures" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Requests today"
          icon="swap_vert"
          value={loading ? <Skeleton className="h-7 w-20" /> : formatNum(stats?.requests_today ?? 0)}
          hint={<ChangeHint change={reqChange} loading={loading} />}
        />
        <Stat
          label="Tokens used today"
          icon="token"
          value={loading ? <Skeleton className="h-7 w-20" /> : formatNum(stats?.tokens_today ?? 0)}
          hint={<ChangeHint change={tokChange} loading={loading} />}
        />
        <Stat
          label="Active keys"
          icon="key"
          value={loading ? <Skeleton className="h-7 w-12" /> : activeKeys}
          hint="of 10 keys allowed"
        />
        <Stat
          label="System status"
          icon="dns"
          value={
            loading ? (
              <Skeleton className="h-7 w-28" />
            ) : (
              <span className="inline-flex items-center gap-2.5 text-[22px]">
                <StatusDot tone={overall.tone} pulse={overall.tone === "success"} />
                {overall.label}
              </span>
            )
          }
          hint={loading ? "Checking services…" : services.length ? `${upCount} of ${services.length} services operational` : "No services reported"}
        />
      </section>

      {/* Usage chart */}
      <Card padded={false} as="section">
        <div className="p-5 pb-0 sm:p-6 sm:pb-0">
          <CardHeader
            title="Usage overview"
            description={`Requests per day over the last ${rangeDays} days`}
            actions={
              <Segmented
                ariaLabel="Chart range"
                size="sm"
                value={chartRange}
                onChange={(v) => setChartRange(v)}
                items={(["7D", "30D", "90D"] as const).map((r) => ({ value: r, label: r }))}
              />
            }
          />
        </div>
        <div className="flex h-[300px] gap-3 p-5 pt-6 sm:h-[340px] sm:p-6">
          {/* Y-axis labels */}
          <div className="flex w-10 shrink-0 flex-col justify-between pb-6 text-right text-[12px] leading-none text-fg-3 tabular" aria-hidden>
            <span>{formatNum(maxChartVal)}</span>
            <span>{formatNum(Math.round(maxChartVal * 0.75))}</span>
            <span>{formatNum(Math.round(maxChartVal * 0.5))}</span>
            <span>{formatNum(Math.round(maxChartVal * 0.25))}</span>
            <span>0</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div
              className="relative flex-1 border-b border-line"
              role="img"
              aria-label={
                daily.length
                  ? `Requests per day. Highest ${maxChartVal.toLocaleString()}; today ${(stats?.requests_today ?? 0).toLocaleString()}.`
                  : "No usage data"
              }
              onMouseLeave={() => setHoverIdx(null)}
            >
              {/* Gridlines */}
              {[0, 25, 50, 75].map((t) => (
                <div key={t} className="absolute left-0 w-full border-t border-dashed border-line" style={{ top: `${t}%` }} />
              ))}

              {loading && <Skeleton className="absolute inset-0 opacity-60" />}

              {chart.line && (
                <svg className="absolute inset-0 h-full w-full overflow-visible" preserveAspectRatio="none" viewBox={`0 0 ${chartW} ${chartH}`} aria-hidden>
                  <path d={chart.area} fill="var(--fg)" opacity="0.06" />
                  <path d={chart.line} fill="none" stroke="var(--fg)" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </svg>
              )}

              {/* Points + hover targets (HTML so dots stay round at any aspect ratio) */}
              {chart.points.map((p, i) => (
                <div
                  key={i}
                  className="absolute top-0 h-full -translate-x-1/2"
                  style={{ left: `${p.x}%`, width: `${Math.max(100 / Math.max(chart.points.length, 1), 2)}%` }}
                  onMouseEnter={() => setHoverIdx(i)}
                >
                  <span
                    className={cx(
                      "absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-fg transition-transform",
                      hoverIdx === i ? "scale-150" : chart.points.length > 40 && "scale-0",
                    )}
                    style={{ top: `${p.y}%` }}
                  />
                </div>
              ))}

              {hovered && hoveredPt && (
                <>
                  <div className="pointer-events-none absolute top-0 h-full border-l border-line-strong" style={{ left: `${hoveredPt.x}%` }} />
                  <div
                    className={cx(
                      "pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-xl border border-line bg-surface px-3 py-2 text-[12.5px] shadow-md",
                      hoveredPt.y >= 35 && "-translate-y-full",
                    )}
                    style={{
                      left: `${Math.min(Math.max(hoveredPt.x, 12), 88)}%`,
                      top: hoveredPt.y >= 35 ? `calc(${hoveredPt.y}% - 10px)` : `calc(${hoveredPt.y}% + 12px)`,
                    }}
                  >
                    <div className="text-fg-3">{shortDate(hovered.date)}</div>
                    <div className="mt-0.5 font-semibold text-fg tabular">{hovered.requests.toLocaleString()} requests</div>
                    <div className="text-fg-3 tabular">{hovered.tokens.toLocaleString()} tokens</div>
                  </div>
                </>
              )}

              {!chart.line && !loading && (
                <div className="absolute inset-0 grid place-items-center">
                  <EmptyState compact icon="bar_chart" title="No usage data yet" description="Requests made with your API keys will be charted here." />
                </div>
              )}
            </div>
            {/* X-axis labels */}
            <div className="flex h-6 items-end justify-between text-[12px] text-fg-3" aria-hidden>
              <span>{daily[0] ? shortDate(daily[0].date) : ""}</span>
              {daily.length > 2 && <span>{shortDate(daily[Math.floor(daily.length / 2)].date)}</span>}
              <span>{daily.length > 1 ? shortDate(daily[daily.length - 1].date) : ""}</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Activity + status */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        <Card padded={false} className="overflow-hidden">
          <div className="p-5 sm:px-6">
            <CardHeader title="Recent endpoints" description="The last 10 calls made to your gateway" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-[12.5px] text-fg-3">
                  <th scope="col" className="px-5 py-2.5 font-medium sm:px-6">Method</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Path</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium sm:px-6">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-[14px]">
                {loading ? (
                  [0, 1, 2, 3].map((i) => (
                    <tr key={i}>
                      <td colSpan={4} className="px-5 py-3 sm:px-6"><Skeleton className="h-5" /></td>
                    </tr>
                  ))
                ) : recent.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState compact icon="swap_vert" title="No requests yet" description="Calls to /v1 endpoints will show up here." />
                    </td>
                  </tr>
                ) : recent.map((r, i) => (
                  <tr key={i} className="transition-colors hover:bg-surface-2/60">
                    <td className="px-5 py-3 sm:px-6">
                      <Badge tone={r.method === "POST" ? "solid" : "outline"}>{r.method}</Badge>
                    </td>
                    <td className="max-w-[280px] truncate px-3 py-3 text-fg-2" title={r.path}>{r.path}</td>
                    <td className="px-3 py-3">
                      <span className={cx("inline-flex items-center gap-1.5 font-medium tabular", r.status_code < 400 ? "text-success" : "text-error")}>
                        <Icon name={r.status_code < 400 ? "check_circle" : "error"} size={14} />
                        {r.status_code}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right text-fg-2 tabular sm:px-6">{r.latency_ms}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card padded={false} className="flex flex-col">
          <div className="p-5 sm:px-6">
            <CardHeader title="System status" description="Services behind the gateway" />
          </div>
          <ul className="flex-1 divide-y divide-line border-t border-line">
            {loading ? (
              [0, 1, 2].map((i) => <li key={i} className="px-5 py-3.5 sm:px-6"><Skeleton className="h-5" /></li>)
            ) : services.length === 0 ? (
              <li><EmptyState compact icon="dns" title="No services reported" description="The gateway didn't return any service checks." /></li>
            ) : services.map((s, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
                <span className="min-w-0 truncate text-[14px] text-fg">{s.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-[13px]">
                  {s.latency_ms !== null && s.latency_ms !== undefined && (
                    <span className="text-fg-3 tabular">{s.latency_ms}ms</span>
                  )}
                  <StatusDot tone={STATUS_TONE[s.status] ?? "neutral"} />
                  <span className={cx("font-medium capitalize", s.status === "operational" ? "text-success" : s.status === "degraded" ? "text-warning" : s.status === "down" ? "text-error" : "text-fg-3")}>
                    {s.status}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-5 py-3 sm:px-6">
            <a href="#" className="inline-flex items-center gap-1.5 rounded text-[13px] text-fg-2 transition-colors hover:text-fg">
              View status page
              <Icon name="open_in_new" size={13} />
            </a>
          </div>
        </Card>
      </section>
      </div>
    </div>
  );
}

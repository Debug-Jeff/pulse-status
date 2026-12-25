"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface HistoryBar {
  id: string;
  status: "UP" | "DEGRADED" | "DOWN" | "EMPTY";
  latencyMs: number;
  statusCode: number | null;
  checkedAt: string | null;
  errorMessage: string | null;
}

interface LatencyPoint {
  time: string;
  ms: number;
  status: string;
  code: number | null;
}

interface MonitorItem {
  id: number;
  name: string;
  slug: string;
  url: string;
  groupName: string;
  currentStatus: "UP" | "DEGRADED" | "DOWN";
  lastStatusCode: number | null;
  lastLatencyMs: number;
  lastCheckedAt: string;
  lastError: string | null;
  serverHeader: string | null;
  totalChecks: number;
  uptimePct: number;
  p50Ms: number;
  p95Ms: number;
  historyBars: HistoryBar[];
  recentSeries: LatencyPoint[];
}

interface StatusPayload {
  overallStatus: "OPERATIONAL" | "DEGRADED" | "OUTAGE";
  overallUptime: number;
  avgP95: number;
  monitorCount: number;
  totalProbes: number;
  monitors: MonitorItem[];
}

interface AdHocProbe {
  url: string;
  finalUrl: string;
  status: "UP" | "DEGRADED" | "DOWN";
  statusCode: number | null;
  latencyMs: number;
  errorMessage: string | null;
  serverHeader: string | null;
  cacheHeader: string | null;
  contentType: string | null;
  checkedAt: string;
}

function formatAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const secs = Math.floor(diff / 1000);
  if (secs < 10) return "Just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function PulseDashboard() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<string>("ALL");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Instant public URL prober
  const [probeInput, setProbeInput] = useState("");
  const [probingCustom, setProbingCustom] = useState(false);
  const [customResult, setCustomResult] = useState<AdHocProbe | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load telemetry");
      const json = (await res.json()) as StatusPayload;
      setData(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load status page");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handlePingOne = async (id: number, name: string) => {
    setCheckingId(id);
    try {
      const res = await fetch(`/api/monitors/${id}/check`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Probe skipped");
        return;
      }
      await loadStatus();
      showToast(
        `${name}: ${json.status} (HTTP ${json.statusCode ?? "ERR"}) in ${json.latencyMs} ms`,
      );
    } finally {
      setCheckingId(null);
    }
  };

  const handlePingAll = async () => {
    setCheckingAll(true);
    try {
      const res = await fetch("/api/checks/run-all", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Cooldown active");
        return;
      }
      await loadStatus();
      showToast(`Live HTTP probe completed across ${json.checked} endpoints.`);
    } finally {
      setCheckingAll(false);
    }
  };

  const handleProbeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!probeInput.trim()) return;
    setProbeError(null);
    setCustomResult(null);
    setProbingCustom(true);
    try {
      const res = await fetch("/api/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: probeInput }),
      });
      const json = await res.json();
      if (!res.ok) {
        setProbeError(json.error || "Could not probe URL");
        return;
      }
      setCustomResult(json as AdHocProbe);
    } finally {
      setProbingCustom(false);
    }
  };

  const handleTrackCustomUrl = async () => {
    if (!customResult) return;
    setAddingCustom(true);
    try {
      const res = await fetch("/api/monitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: customResult.url }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Could not add monitor");
        return;
      }
      await loadStatus();
      showToast(
        json.alreadyTracked
          ? "Endpoint is already monitored — ran a fresh check."
          : `Added ${new URL(customResult.url).hostname} to the live board.`,
      );
      setCustomResult(null);
      setProbeInput("");
    } finally {
      setAddingCustom(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Running live telemetry checks...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-line surface p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-warn" />
          <h1 className="text-lg font-semibold">Telemetry unavailable</h1>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <button
            onClick={loadStatus}
            className="mt-4 rounded-full bg-btn px-4 py-2 text-xs font-medium text-btn-ink"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const groups = ["ALL", ...Array.from(new Set(data.monitors.map((m) => m.groupName)))];
  const visibleMonitors =
    groupFilter === "ALL"
      ? data.monitors
      : data.monitors.filter((m) => m.groupName === groupFilter);

  const statusConfig = {
    OPERATIONAL: {
      label: "All Systems Operational",
      sub: "Every monitored endpoint responded with a healthy HTTP status on its latest live check.",
      pill: "bg-ok/15 text-ok border-ok/40",
      dot: "bg-ok",
      icon: CheckCircle2,
      iconColor: "text-ok",
    },
    DEGRADED: {
      label: "Elevated Response Latency",
      sub: "One or more endpoints exceeded the 2,500 ms latency threshold on its latest check.",
      pill: "bg-warn/15 text-warn border-warn/40",
      dot: "bg-warn",
      icon: AlertTriangle,
      iconColor: "text-warn",
    },
    OUTAGE: {
      label: "Endpoint Disruption Detected",
      sub: "One or more monitored URLs failed their latest live HTTP health probe.",
      pill: "bg-bad/15 text-bad border-bad/40",
      dot: "bg-bad",
      icon: XCircle,
      iconColor: "text-bad",
    },
  }[data.overallStatus];

  const OverallIcon = statusConfig.icon;

  return (
    <div className="min-h-screen pb-16">
      {/* Clean Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-page/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-btn text-btn-ink">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-ink">Pulse</h1>
              <p className="text-[11px] text-muted">Live HTTP Uptime &amp; Latency Monitor</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 text-xs text-muted sm:inline-flex">
              <span className={`h-2 w-2 rounded-full ${statusConfig.dot}`} />
              Last check: {data.monitors[0] ? formatAgo(data.monitors[0].lastCheckedAt) : "—"}
            </span>
            <button
              onClick={handlePingAll}
              disabled={checkingAll}
              className="inline-flex items-center gap-1.5 rounded-full bg-btn px-3.5 py-1.5 text-xs font-medium text-btn-ink transition hover:bg-btn-hover disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`} />
              {checkingAll ? "Probing all..." : "Check All Now"}
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-line bg-btn px-4 py-2.5 text-xs font-medium text-btn-ink shadow-lg">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-8 sm:px-6">
        {/* Overall Health Banner */}
        <section className="rounded-2xl border border-line surface p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <OverallIcon className={`mt-0.5 h-7 w-7 shrink-0 ${statusConfig.iconColor}`} />
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-ink">
                  {statusConfig.label}
                </h2>
                <p className="mt-0.5 text-sm text-muted">{statusConfig.sub}</p>
              </div>
            </div>
            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${statusConfig.pill}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dot}`} />
              {data.overallStatus}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-line pt-5 sm:grid-cols-4">
            <div className="rounded-xl bg-fill p-3.5">
              <p className="text-[11px] font-medium text-muted">
                Measured Uptime
              </p>
              <p className="mt-1 text-2xl font-semibold text-ink">
                {data.overallUptime}%
              </p>
            </div>
            <div className="rounded-xl bg-fill p-3.5">
              <p className="text-[11px] font-medium text-muted">
                Fleet Avg p95
              </p>
              <p className="mt-1 text-2xl font-semibold text-ink">
                {data.avgP95} <span className="text-sm font-normal text-muted">ms</span>
              </p>
            </div>
            <div className="rounded-xl bg-fill p-3.5">
              <p className="text-[11px] font-medium text-muted">
                Active Endpoints
              </p>
              <p className="mt-1 text-2xl font-semibold text-ink">
                {data.monitorCount}
              </p>
            </div>
            <div className="rounded-xl bg-fill p-3.5">
              <p className="text-[11px] font-medium text-muted">
                Recorded Probes
              </p>
              <p className="mt-1 text-2xl font-semibold text-ink">
                {data.totalProbes}
              </p>
            </div>
          </div>
        </section>

        {/* Live Public URL Prober */}
        <section className="rounded-2xl border border-line surface p-5 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Globe className="h-4 w-4 text-ok" />
                Live Endpoint Checker
              </h3>
              <p className="mt-0.5 text-xs text-muted">
                Run a real server-side HTTP check against any public HTTPS site to inspect status, latency, and headers.
              </p>
            </div>
          </div>

          <form onSubmit={handleProbeUrl} className="mt-3.5 flex flex-col gap-2 sm:flex-row">
            <input
              value={probeInput}
              onChange={(e) => setProbeInput(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 rounded-xl border border-line bg-field placeholder:text-muted px-3.5 py-2.5 text-sm outline-none focus:border-btn"
            />
            <button
              type="submit"
              disabled={probingCustom}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-btn px-5 py-2.5 text-xs font-semibold text-btn-ink transition hover:bg-btn-hover disabled:opacity-60"
            >
              {probingCustom ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Activity className="h-3.5 w-3.5" />
              )}
              {probingCustom ? "Probing..." : "Test URL"}
            </button>
          </form>

          {probeError && (
            <p className="mt-2.5 text-xs text-bad">{probeError}</p>
          )}

          {customResult && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-fill p-3.5 text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      customResult.status === "UP"
                        ? "bg-ok/15 text-ok"
                        : customResult.status === "DEGRADED"
                          ? "bg-warn/15 text-warn"
                          : "bg-bad/15 text-bad"
                    }`}
                  >
                    {customResult.status} · HTTP {customResult.statusCode ?? "ERR"}
                  </span>
                  <span className="font-semibold text-ink">
                    {customResult.latencyMs} ms
                  </span>
                  {customResult.serverHeader && (
                    <span className="inline-flex items-center gap-1 rounded bg-field px-2 py-0.5 text-[11px] text-soft border border-line">
                      <Server className="h-3 w-3" />
                      {customResult.serverHeader}
                    </span>
                  )}
                  {customResult.cacheHeader && (
                    <span className="rounded bg-field px-2 py-0.5 text-[11px] text-soft border border-line">
                      cache: {customResult.cacheHeader}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted">
                  {customResult.finalUrl}
                  {customResult.errorMessage ? ` — ${customResult.errorMessage}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={handleTrackCustomUrl}
                disabled={addingCustom}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-field px-3 py-1.5 text-xs font-medium text-ink hover:bg-fill disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {addingCustom ? "Adding..." : "Track on board"}
              </button>
            </div>
          )}
        </section>

        {/* Monitored Services */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-ink">Monitored Endpoints</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {groups.map((g) => (
                <button
                  key={g}
                  onClick={() => setGroupFilter(g)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    groupFilter === g
                      ? "border-btn bg-btn text-btn-ink"
                      : "border-line bg-field text-soft hover:border-muted hover:text-ink"
                  }`}
                >
                  {g === "ALL" ? `All (${data.monitors.length})` : g}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {visibleMonitors.map((m) => {
              const isExpanded = expandedId === m.id;
              const badgeColor =
                m.currentStatus === "UP"
                  ? "bg-ok/15 text-ok border-ok/40"
                  : m.currentStatus === "DEGRADED"
                    ? "bg-warn/15 text-warn border-warn/40"
                    : "bg-bad/15 text-bad border-bad/40";
              const dotColor =
                m.currentStatus === "UP"
                  ? "bg-ok"
                  : m.currentStatus === "DEGRADED"
                    ? "bg-warn"
                    : "bg-bad";

              return (
                <div
                  key={m.id}
                  className="overflow-hidden rounded-2xl border border-line surface shadow-xs transition hover:border-muted"
                >
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                          <h4 className="font-semibold text-ink">{m.name}</h4>
                          <span className="rounded-md bg-fill px-2 py-0.5 text-[11px] font-medium text-soft">
                            {m.groupName}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeColor}`}
                          >
                            {m.currentStatus}
                            {m.lastStatusCode ? ` · ${m.lastStatusCode}` : ""}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2.5">
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink"
                          >
                            {m.url.replace("https://", "")}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          {m.serverHeader && (
                            <span className="text-[11px] text-muted">
                              · {m.serverHeader}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex w-full items-center gap-2.5 sm:w-auto">
                        <div className="mr-auto sm:mr-0 sm:text-right">
                          <p className="text-sm font-semibold text-ink">
                            {m.lastLatencyMs} ms
                          </p>
                          <p className="text-[11px] text-muted">
                            {m.uptimePct}% · {m.totalChecks}{" "}
                            {m.totalChecks === 1 ? "check" : "checks"}
                          </p>
                        </div>

                        <button
                          onClick={() => handlePingOne(m.id, m.name)}
                          disabled={checkingId === m.id}
                          title="Run a live HTTP probe now"
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-fill px-3 text-xs font-medium text-ink transition hover:bg-fill disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${checkingId === m.id ? "animate-spin" : ""}`}
                          />
                          Probe
                        </button>

                        <button
                          onClick={() => setExpandedId(isExpanded ? null : m.id)}
                          aria-label="Toggle latency chart"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition hover:bg-fill hover:text-ink"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Real Recorded Checks Bar Strip (no fabricated history) */}
                    <div className="mt-4">
                      <div className="flex h-6 items-end gap-[3px]">
                        {m.historyBars.map((bar) => {
                          const barBg =
                            bar.status === "UP"
                              ? "bg-ok hover:opacity-80"
                              : bar.status === "DEGRADED"
                                ? "bg-warn hover:opacity-80"
                                : bar.status === "DOWN"
                                  ? "bg-bad hover:opacity-80"
                                  : "bg-fill";
                          const tip =
                            bar.status === "EMPTY"
                              ? "Awaiting future scheduled or manual probe"
                              : `${new Date(bar.checkedAt!).toLocaleString()} · ${bar.status} (HTTP ${bar.statusCode ?? "ERR"}) · ${bar.latencyMs} ms`;
                          return (
                            <div
                              key={bar.id}
                              title={tip}
                              className={`h-full flex-1 rounded-[3px] transition ${barBg}`}
                            />
                          );
                        })}
                      </div>
                      <div className="mt-1.5 flex justify-between text-[11px] text-muted">
                        <span>Last 30 real checks (oldest → newest)</span>
                        <span>Last probed {formatAgo(m.lastCheckedAt)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Real Telemetry Chart */}
                  {isExpanded && (
                    <div className="border-t border-line bg-fill px-4 py-4 sm:px-5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
                        <span className="font-medium text-ink">
                          Measured Response Time (ms)
                        </span>
                        <div className="flex items-center gap-4 ">
                          <span>p50: {m.p50Ms} ms</span>
                          <span>p95: {m.p95Ms} ms</span>
                          <span>Samples: {m.totalChecks}</span>
                        </div>
                      </div>
                      {m.recentSeries.length < 2 ? (
                        <div className="flex items-center justify-between rounded-xl border border-line bg-field px-4 py-5 text-xs text-muted">
                          <span>
                            Only {m.recentSeries.length} live sample recorded so far ({m.lastLatencyMs} ms). Click{" "}
                            <strong className="text-ink">Probe</strong> to record another live measurement.
                          </span>
                          <button
                            onClick={() => handlePingOne(m.id, m.name)}
                            disabled={checkingId === m.id}
                            className="rounded-full bg-btn px-3 py-1.5 text-xs font-medium text-btn-ink"
                          >
                            Probe now
                          </button>
                        </div>
                      ) : (
                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                              data={m.recentSeries}
                              margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                            >
                              <defs>
                                <linearGradient id={`grad-${m.id}`} x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#4BE3A0" stopOpacity={0.28} />
                                  <stop offset="95%" stopColor="#4BE3A0" stopOpacity={0.02} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" stroke="#3049B5" />
                              <XAxis
                                dataKey="time"
                                tick={{ fontSize: 10, fill: "#A9B8F2" }}
                                tickLine={false}
                                axisLine={false}
                              />
                              <YAxis
                                tick={{ fontSize: 10, fill: "#A9B8F2" }}
                                tickLine={false}
                                axisLine={false}
                                unit="ms"
                              />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "#0B1A5C",
                                  border: "none",
                                  borderRadius: "10px",
                                  color: "#F2F5FF",
                                  fontSize: "12px",
                                }}
                              />
                              <Area
                                type="monotone"
                                dataKey="ms"
                                stroke="#4BE3A0"
                                strokeWidth={2}
                                fill={`url(#grad-${m.id})`}
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}

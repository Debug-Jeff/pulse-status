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
        <div className="flex items-center gap-2.5 text-sm text-stone-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Running live telemetry checks...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-amber-600" />
          <h1 className="text-lg font-semibold">Telemetry unavailable</h1>
          <p className="mt-1 text-sm text-stone-500">{error}</p>
          <button
            onClick={loadStatus}
            className="mt-4 rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white"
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
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
      icon: CheckCircle2,
      iconColor: "text-emerald-600",
    },
    DEGRADED: {
      label: "Elevated Response Latency",
      sub: "One or more endpoints exceeded the 2,500 ms latency threshold on its latest check.",
      pill: "bg-amber-50 text-amber-800 border-amber-200",
      dot: "bg-amber-500",
      icon: AlertTriangle,
      iconColor: "text-amber-600",
    },
    OUTAGE: {
      label: "Endpoint Disruption Detected",
      sub: "One or more monitored URLs failed their latest live HTTP health probe.",
      pill: "bg-red-50 text-red-700 border-red-200",
      dot: "bg-red-500",
      icon: XCircle,
      iconColor: "text-red-600",
    },
  }[data.overallStatus];

  const OverallIcon = statusConfig.icon;

  return (
    <div className="min-h-screen pb-16">
      {/* Clean Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#f7f6f2]/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-900 text-emerald-400">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-stone-900">Pulse</h1>
              <p className="text-[11px] text-stone-500">Live HTTP Uptime &amp; Latency Monitor</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 font-mono text-xs text-stone-500 sm:inline-flex">
              <span className={`h-2 w-2 rounded-full ${statusConfig.dot}`} />
              Last check: {data.monitors[0] ? formatAgo(data.monitors[0].lastCheckedAt) : "—"}
            </span>
            <button
              onClick={handlePingAll}
              disabled={checkingAll}
              className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`} />
              {checkingAll ? "Probing all..." : "Check All Now"}
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-stone-800 bg-stone-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-5xl space-y-6 px-4 pt-8 sm:px-6">
        {/* Overall Health Banner */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <OverallIcon className={`mt-0.5 h-7 w-7 shrink-0 ${statusConfig.iconColor}`} />
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-stone-900">
                  {statusConfig.label}
                </h2>
                <p className="mt-0.5 text-sm text-stone-500">{statusConfig.sub}</p>
              </div>
            </div>
            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${statusConfig.pill}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusConfig.dot}`} />
              {data.overallStatus}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-stone-100 pt-5 sm:grid-cols-4">
            <div className="rounded-xl bg-stone-50/80 p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                Measured Uptime
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-stone-900">
                {data.overallUptime}%
              </p>
            </div>
            <div className="rounded-xl bg-stone-50/80 p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                Fleet Avg p95
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-stone-900">
                {data.avgP95} <span className="text-sm font-normal text-stone-500">ms</span>
              </p>
            </div>
            <div className="rounded-xl bg-stone-50/80 p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                Active Endpoints
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-stone-900">
                {data.monitorCount}
              </p>
            </div>
            <div className="rounded-xl bg-stone-50/80 p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                Recorded Probes
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-stone-900">
                {data.totalProbes}
              </p>
            </div>
          </div>
        </section>

        {/* Live Public URL Prober */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                <Globe className="h-4 w-4 text-emerald-600" />
                Live Endpoint Checker
              </h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Run a real server-side HTTP check against any public HTTPS site to inspect status, latency, and headers.
              </p>
            </div>
          </div>

          <form onSubmit={handleProbeUrl} className="mt-3.5 flex flex-col gap-2 sm:flex-row">
            <input
              value={probeInput}
              onChange={(e) => setProbeInput(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 rounded-xl border border-stone-300 bg-stone-50/50 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-stone-900 focus:bg-white"
            />
            <button
              type="submit"
              disabled={probingCustom}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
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
            <p className="mt-2.5 text-xs text-red-600">{probeError}</p>
          )}

          {customResult && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      customResult.status === "UP"
                        ? "bg-emerald-100 text-emerald-800"
                        : customResult.status === "DEGRADED"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-red-100 text-red-700"
                    }`}
                  >
                    {customResult.status} · HTTP {customResult.statusCode ?? "ERR"}
                  </span>
                  <span className="font-mono font-semibold text-stone-900">
                    {customResult.latencyMs} ms
                  </span>
                  {customResult.serverHeader && (
                    <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 font-mono text-[11px] text-stone-600 border border-stone-200">
                      <Server className="h-3 w-3" />
                      {customResult.serverHeader}
                    </span>
                  )}
                  {customResult.cacheHeader && (
                    <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-stone-600 border border-stone-200">
                      cache: {customResult.cacheHeader}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-stone-500">
                  {customResult.finalUrl}
                  {customResult.errorMessage ? ` — ${customResult.errorMessage}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={handleTrackCustomUrl}
                disabled={addingCustom}
                className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-50"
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
            <h3 className="text-base font-semibold text-stone-900">Monitored Endpoints</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {groups.map((g) => (
                <button
                  key={g}
                  onClick={() => setGroupFilter(g)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    groupFilter === g
                      ? "border-stone-900 bg-stone-900 text-white"
                      : "border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900"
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
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : m.currentStatus === "DEGRADED"
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-red-50 text-red-700 border-red-200";
              const dotColor =
                m.currentStatus === "UP"
                  ? "bg-emerald-500"
                  : m.currentStatus === "DEGRADED"
                    ? "bg-amber-500"
                    : "bg-red-500";

              return (
                <div
                  key={m.id}
                  className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs transition hover:border-stone-300"
                >
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                          <h4 className="font-semibold text-stone-900">{m.name}</h4>
                          <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                            {m.groupName}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${badgeColor}`}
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
                            className="inline-flex items-center gap-1 font-mono text-xs text-stone-500 hover:text-stone-900"
                          >
                            {m.url.replace("https://", "")}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          {m.serverHeader && (
                            <span className="font-mono text-[11px] text-stone-400">
                              · {m.serverHeader}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="text-right font-mono">
                          <p className="text-sm font-semibold text-stone-900">
                            {m.lastLatencyMs} ms
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {m.uptimePct}% · {m.totalChecks}{" "}
                            {m.totalChecks === 1 ? "check" : "checks"}
                          </p>
                        </div>

                        <button
                          onClick={() => handlePingOne(m.id, m.name)}
                          disabled={checkingId === m.id}
                          title="Run a live HTTP probe now"
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 text-xs font-medium text-stone-800 transition hover:bg-stone-100 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${checkingId === m.id ? "animate-spin" : ""}`}
                          />
                          Probe
                        </button>

                        <button
                          onClick={() => setExpandedId(isExpanded ? null : m.id)}
                          aria-label="Toggle latency chart"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 text-stone-500 transition hover:bg-stone-50 hover:text-stone-900"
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
                              ? "bg-emerald-500 hover:bg-emerald-600"
                              : bar.status === "DEGRADED"
                                ? "bg-amber-400 hover:bg-amber-500"
                                : bar.status === "DOWN"
                                  ? "bg-red-500 hover:bg-red-600"
                                  : "bg-stone-100";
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
                      <div className="mt-1.5 flex justify-between text-[11px] text-stone-400">
                        <span>Last 30 real checks (oldest → newest)</span>
                        <span>Last probed {formatAgo(m.lastCheckedAt)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Real Telemetry Chart */}
                  {isExpanded && (
                    <div className="border-t border-stone-100 bg-stone-50/70 px-4 py-4 sm:px-5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
                        <span className="font-medium text-stone-900">
                          Measured Response Time (ms)
                        </span>
                        <div className="flex items-center gap-4 font-mono">
                          <span>p50: {m.p50Ms} ms</span>
                          <span>p95: {m.p95Ms} ms</span>
                          <span>Samples: {m.totalChecks}</span>
                        </div>
                      </div>
                      {m.recentSeries.length < 2 ? (
                        <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-white px-4 py-5 text-xs text-stone-500">
                          <span>
                            Only {m.recentSeries.length} live sample recorded so far ({m.lastLatencyMs} ms). Click{" "}
                            <strong className="text-stone-800">Probe</strong> to record another live measurement.
                          </span>
                          <button
                            onClick={() => handlePingOne(m.id, m.name)}
                            disabled={checkingId === m.id}
                            className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white"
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
                                  <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                                  <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                              <XAxis
                                dataKey="time"
                                tick={{ fontSize: 10, fill: "#78716c" }}
                                tickLine={false}
                                axisLine={false}
                              />
                              <YAxis
                                tick={{ fontSize: 10, fill: "#78716c" }}
                                tickLine={false}
                                axisLine={false}
                                unit="ms"
                              />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "#1c1917",
                                  border: "none",
                                  borderRadius: "10px",
                                  color: "#fafaf9",
                                  fontSize: "12px",
                                }}
                              />
                              <Area
                                type="monotone"
                                dataKey="ms"
                                stroke="#059669"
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

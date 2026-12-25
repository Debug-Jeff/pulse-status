"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Eye,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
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

interface DailyBar {
  date: string;
  status: "UP" | "DEGRADED" | "DOWN" | "NO_DATA";
  avgMs: number;
  checks: number;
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
  uptimePct: number;
  p50Ms: number;
  p95Ms: number;
  dailyBars: DailyBar[];
  recentSeries: LatencyPoint[];
}

interface IncidentUpdate {
  id: number;
  status: string;
  message: string;
  authorName: string;
  createdAt: string;
}

interface IncidentItem {
  id: number;
  monitorId: number | null;
  monitorName: string | null;
  title: string;
  severity: "MINOR" | "MAJOR" | "MAINTENANCE";
  status: "INVESTIGATING" | "IDENTIFIED" | "MONITORING" | "RESOLVED";
  startedAt: string;
  resolvedAt: string | null;
  updates: IncidentUpdate[];
}

interface StatusPayload {
  overallStatus: "OPERATIONAL" | "DEGRADED" | "OUTAGE";
  overallUptime: number;
  avgP95: number;
  monitorCount: number;
  operator: { name: string; role: string; email: string } | null;
  monitors: MonitorItem[];
  incidents: IncidentItem[];
}

function formatAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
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
  const [authBusy, setAuthBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("https://");
  const [newGroup, setNewGroup] = useState("Custom Endpoints");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [incTitle, setIncTitle] = useState("");
  const [incMonitorId, setIncMonitorId] = useState<string>("");
  const [incSeverity, setIncSeverity] = useState<"MINOR" | "MAJOR" | "MAINTENANCE">("MINOR");
  const [incMessage, setIncMessage] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to fetch telemetry");
      const json = (await res.json()) as StatusPayload;
      setData(json);
      if (json.monitors.length > 0 && expandedId === null) {
        setExpandedId(json.monitors[0].id);
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load status page");
    } finally {
      setLoading(false);
    }
  }, [expandedId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleDemoLogin = async () => {
    setAuthBusy(true);
    try {
      await fetch("/api/auth/demo", { method: "POST" });
      await loadStatus();
      showToast("Signed in as On-Call Operator — live pings & controls unlocked.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    setAuthBusy(true);
    try {
      await fetch("/api/auth/demo", { method: "DELETE" });
      await loadStatus();
      showToast("Switched back to public read-only status view.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePingOne = async (id: number, name: string) => {
    setCheckingId(id);
    try {
      const res = await fetch(`/api/monitors/${id}/check`, { method: "POST" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        showToast(j.error || "Sign in as Operator to run live checks.");
        return;
      }
      const outcome = await res.json();
      await loadStatus();
      showToast(
        `${name}: ${outcome.status} (${outcome.statusCode ?? "ERR"}) in ${outcome.latencyMs} ms`,
      );
    } finally {
      setCheckingId(null);
    }
  };

  const handlePingAll = async () => {
    setCheckingAll(true);
    try {
      const res = await fetch("/api/checks/run-all", { method: "POST" });
      if (!res.ok) {
        showToast("Sign in as Operator to run live checks.");
        return;
      }
      const out = await res.json();
      await loadStatus();
      showToast(`Live HTTP probe completed across ${out.checked} endpoints.`);
    } finally {
      setCheckingAll(false);
    }
  };

  const handleAddMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/monitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName, url: newUrl, groupName: newGroup }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Could not add monitor");
        return;
      }
      setShowAddModal(false);
      setNewName("");
      setNewUrl("https://");
      await loadStatus();
      showToast(`Added ${newName} — first live probe returned ${json.check?.latencyMs} ms.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMonitor = async (id: number, name: string) => {
    const res = await fetch(`/api/monitors/${id}`, { method: "DELETE" });
    if (res.ok) {
      await loadStatus();
      showToast(`Removed monitor "${name}".`);
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: incTitle,
          monitorId: incMonitorId ? Number(incMonitorId) : null,
          severity: incSeverity,
          status: "INVESTIGATING",
          message: incMessage,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormError(json.error || "Could not publish incident");
        return;
      }
      setShowIncidentModal(false);
      setIncTitle("");
      setIncMessage("");
      await loadStatus();
      showToast("Incident published to the live status timeline.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveIncident = async (incidentId: number) => {
    const res = await fetch("/api/incidents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        incidentId,
        status: "RESOLVED",
        message: "Verified recovery across live HTTP probes. Latency and error rates are nominal.",
      }),
    });
    if (res.ok) {
      await loadStatus();
      showToast("Incident marked as Resolved.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-stone-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading live telemetry...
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

  const isOperator = Boolean(data.operator);
  const groups = ["ALL", ...Array.from(new Set(data.monitors.map((m) => m.groupName)))];
  const visibleMonitors =
    groupFilter === "ALL"
      ? data.monitors
      : data.monitors.filter((m) => m.groupName === groupFilter);

  const statusConfig = {
    OPERATIONAL: {
      label: "All Systems Operational",
      sub: "All monitored web apps and edge endpoints are responding normally.",
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
      icon: CheckCircle2,
      iconColor: "text-emerald-600",
    },
    DEGRADED: {
      label: "Partial Performance Degradation",
      sub: "One or more services are reporting elevated latency or an active incident.",
      pill: "bg-amber-50 text-amber-800 border-amber-200",
      dot: "bg-amber-500",
      icon: AlertTriangle,
      iconColor: "text-amber-600",
    },
    OUTAGE: {
      label: "Service Disruption Detected",
      sub: "One or more endpoints failed their latest HTTP health check.",
      pill: "bg-red-50 text-red-700 border-red-200",
      dot: "bg-red-500",
      icon: XCircle,
      iconColor: "text-red-600",
    },
  }[data.overallStatus];

  const OverallIcon = statusConfig.icon;

  return (
    <div className="min-h-screen pb-16">
      {/* Top Preview / Operator Bar */}
      <div className="border-b border-stone-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5 text-xs">
            {isOperator ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Operator Mode ({data.operator?.name})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                <Eye className="h-3.5 w-3.5" />
                Public Read-Only Status Page
              </span>
            )}
            <span className="hidden text-stone-500 sm:inline">
              {isOperator
                ? "Trigger live HTTP probes, add monitors, or post incident updates."
                : "Sign in as Demo Operator to trigger live checks or manage monitors."}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isOperator ? (
              <>
                <button
                  onClick={handlePingAll}
                  disabled={checkingAll}
                  className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`} />
                  {checkingAll ? "Probing all..." : "Ping All Now"}
                </button>
                <button
                  onClick={() => {
                    setFormError(null);
                    setShowAddModal(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition hover:bg-stone-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Monitor
                </button>
                <button
                  onClick={() => {
                    setFormError(null);
                    setShowIncidentModal(true);
                  }}
                  className="hidden items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition hover:bg-stone-50 sm:inline-flex"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Log Incident
                </button>
                <button
                  onClick={handleLogout}
                  disabled={authBusy}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Guest view
                </button>
              </>
            ) : (
              <button
                onClick={handleDemoLogin}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800 disabled:opacity-60"
              >
                {authBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                Demo as Operator (1-click)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-stone-800 bg-stone-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-5xl space-y-8 px-4 pt-8 sm:px-6">
        {/* Brand Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-900 text-emerald-400 shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-900">Pulse Status</h1>
              <p className="text-xs text-stone-500">
                Real-time HTTP uptime &amp; latency monitor · PostgreSQL telemetry
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-stone-500 font-mono">
            <span className={`h-2 w-2 rounded-full ${statusConfig.dot}`} />
            <span>
              Last probe:{" "}
              {data.monitors[0] ? formatAgo(data.monitors[0].lastCheckedAt) : "—"}
            </span>
          </div>
        </header>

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
                30-Day Uptime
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
                Active Monitors
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-stone-900">
                {data.monitorCount}
              </p>
            </div>
            <div className="rounded-xl bg-stone-50/80 p-3.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                Open Incidents
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-stone-900">
                {data.incidents.filter((i) => i.status !== "RESOLVED").length}
              </p>
            </div>
          </div>
        </section>

        {/* Monitors List */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-stone-900">Monitored Services</h3>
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
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeColor}`}
                          >
                            {m.currentStatus}
                            {m.lastStatusCode ? ` · ${m.lastStatusCode}` : ""}
                          </span>
                        </div>
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-stone-500 hover:text-stone-800"
                        >
                          {m.url.replace("https://", "")}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right font-mono">
                          <p className="text-sm font-semibold text-stone-900">{m.uptimePct}%</p>
                          <p className="text-[11px] text-stone-500">
                            {m.lastLatencyMs} ms · p95 {m.p95Ms} ms
                          </p>
                        </div>

                        {isOperator && (
                          <button
                            onClick={() => handlePingOne(m.id, m.name)}
                            disabled={checkingId === m.id}
                            title="Run live HTTP check now"
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 text-xs font-medium text-stone-800 transition hover:bg-stone-100 disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${checkingId === m.id ? "animate-spin" : ""}`}
                            />
                            Ping
                          </button>
                        )}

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

                    {/* 30-day Uptime Bars */}
                    <div className="mt-4">
                      <div className="flex h-7 items-end gap-[3px]">
                        {m.dailyBars.map((bar) => {
                          const barBg =
                            bar.status === "UP"
                              ? "bg-emerald-500 hover:bg-emerald-600"
                              : bar.status === "DEGRADED"
                                ? "bg-amber-400 hover:bg-amber-500"
                                : bar.status === "DOWN"
                                  ? "bg-red-500 hover:bg-red-600"
                                  : "bg-stone-200";
                          return (
                            <div
                              key={bar.date}
                              title={`${bar.date}: ${bar.status}${bar.avgMs ? ` (avg ${bar.avgMs} ms, ${bar.checks} checks)` : ""}`}
                              className={`h-full flex-1 rounded-[3px] transition ${barBg}`}
                            />
                          );
                        })}
                      </div>
                      <div className="mt-1.5 flex justify-between text-[11px] text-stone-400">
                        <span>30 days ago</span>
                        <span>Checked {formatAgo(m.lastCheckedAt)}</span>
                        <span>Today</span>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Latency Telemetry Chart */}
                  {isExpanded && (
                    <div className="border-t border-stone-100 bg-stone-50/70 px-4 py-4 sm:px-5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-4 text-xs text-stone-600">
                          <span className="font-medium text-stone-900">
                            Response Time Telemetry (ms)
                          </span>
                          <span className="font-mono">p50: {m.p50Ms} ms</span>
                          <span className="font-mono">p95: {m.p95Ms} ms</span>
                        </div>
                        {isOperator && (
                          <button
                            onClick={() => handleDeleteMonitor(m.id, m.name)}
                            className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove monitor
                          </button>
                        )}
                      </div>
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
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Incident Timeline */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-stone-900">Incident History</h3>
            {isOperator && (
              <button
                onClick={() => {
                  setFormError(null);
                  setShowIncidentModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Post Incident
              </button>
            )}
          </div>

          <div className="space-y-3">
            {data.incidents.map((inc) => {
              const resolved = inc.status === "RESOLVED";
              return (
                <div
                  key={inc.id}
                  className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            resolved
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {inc.status}
                        </span>
                        <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                          {inc.severity}
                        </span>
                        {inc.monitorName && (
                          <span className="text-xs text-stone-500">· {inc.monitorName}</span>
                        )}
                      </div>
                      <h4 className="mt-1.5 text-sm font-semibold text-stone-900">{inc.title}</h4>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs text-stone-400">
                        <Clock className="h-3.5 w-3.5" />
                        {new Date(inc.startedAt).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </span>
                      {isOperator && !resolved && (
                        <button
                          onClick={() => handleResolveIncident(inc.id)}
                          className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5 border-l-2 border-stone-100 pl-4">
                    {inc.updates.map((u) => (
                      <div key={u.id} className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-stone-800">{u.status}</span>
                          <span className="text-stone-400">
                            · {u.authorName} · {formatAgo(u.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-stone-600">{u.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Add Monitor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Add HTTPS Monitor</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddMonitor} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{formError}</div>
              )}
              <div>
                <label className="block text-xs font-medium text-stone-700">Service Name</label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Payments Webhook API"
                  required
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700">
                  Public HTTPS URL
                </label>
                <input
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://example.com"
                  required
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700">Group</label>
                <input
                  value={newGroup}
                  onChange={(e) => setNewGroup(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-full border border-stone-200 px-4 py-2 text-xs font-medium text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save &amp; Probe Now
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Incident Modal */}
      {showIncidentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Publish Status Incident</h3>
              <button
                onClick={() => setShowIncidentModal(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateIncident} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{formError}</div>
              )}
              <div>
                <label className="block text-xs font-medium text-stone-700">Title</label>
                <input
                  value={incTitle}
                  onChange={(e) => setIncTitle(e.target.value)}
                  placeholder="e.g. Elevated API latency in eu-central"
                  required
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700">Service</label>
                  <select
                    value={incMonitorId}
                    onChange={(e) => setIncMonitorId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                  >
                    <option value="">Platform-wide</option>
                    {data.monitors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700">Severity</label>
                  <select
                    value={incSeverity}
                    onChange={(e) =>
                      setIncSeverity(e.target.value as "MINOR" | "MAJOR" | "MAINTENANCE")
                    }
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                  >
                    <option value="MINOR">Minor</option>
                    <option value="MAJOR">Major</option>
                    <option value="MAINTENANCE">Maintenance</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700">Initial Update</label>
                <textarea
                  value={incMessage}
                  onChange={(e) => setIncMessage(e.target.value)}
                  rows={3}
                  placeholder="Describe what operators are investigating..."
                  required
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIncidentModal(false)}
                  className="rounded-full border border-stone-200 px-4 py-2 text-xs font-medium text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Publish Incident
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

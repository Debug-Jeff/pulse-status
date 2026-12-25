import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";
import { getOperatorSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

function computePercentile(nums: number[], p: number): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

export async function GET() {
  try {
    await ensureDbReady();
    const db = getPool();
    const session = await getOperatorSession();

    const monitorsRes = await db.query<{
      id: number;
      name: string;
      slug: string;
      url: string;
      group_name: string;
      expected_status: number;
      active: boolean;
      created_at: Date;
    }>("SELECT * FROM monitors WHERE active = TRUE ORDER BY id ASC");

    const checksRes = await db.query<{
      id: number;
      monitor_id: number;
      status: "UP" | "DEGRADED" | "DOWN";
      status_code: number | null;
      latency_ms: number;
      error_message: string | null;
      checked_at: Date;
    }>(
      `SELECT id, monitor_id, status, status_code, latency_ms, error_message, checked_at
       FROM check_results
       WHERE checked_at >= NOW() - INTERVAL '30 days'
       ORDER BY checked_at ASC`,
    );

    const incidentsRes = await db.query<{
      id: number;
      monitor_id: number | null;
      monitor_name: string | null;
      title: string;
      severity: "MINOR" | "MAJOR" | "MAINTENANCE";
      status: "INVESTIGATING" | "IDENTIFIED" | "MONITORING" | "RESOLVED";
      started_at: Date;
      resolved_at: Date | null;
    }>(
      `SELECT i.*, m.name AS monitor_name
       FROM incidents i
       LEFT JOIN monitors m ON m.id = i.monitor_id
       ORDER BY i.started_at DESC
       LIMIT 12`,
    );

    const updatesRes = await db.query<{
      id: number;
      incident_id: number;
      status: string;
      message: string;
      author_name: string;
      created_at: Date;
    }>("SELECT * FROM incident_updates ORDER BY created_at DESC");

    const updatesByIncident = new Map<number, typeof updatesRes.rows>();
    for (const u of updatesRes.rows) {
      const list = updatesByIncident.get(u.incident_id) ?? [];
      list.push(u);
      updatesByIncident.set(u.incident_id, list);
    }

    const checksByMonitor = new Map<number, typeof checksRes.rows>();
    for (const c of checksRes.rows) {
      const list = checksByMonitor.get(c.monitor_id) ?? [];
      list.push(c);
      checksByMonitor.set(c.monitor_id, list);
    }

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const monitors = monitorsRes.rows.map((m) => {
      const checks = checksByMonitor.get(m.id) ?? [];
      const latest = checks[checks.length - 1] ?? null;
      const total = checks.length;
      const upCount = checks.filter((c) => c.status !== "DOWN").length;
      const uptimePct = total > 0 ? Number(((upCount / total) * 100).toFixed(2)) : 100;
      const latencies = checks.map((c) => c.latency_ms);
      const p50Ms = computePercentile(latencies, 50);
      const p95Ms = computePercentile(latencies, 95);

      // Build 30 daily buckets
      const dailyBars = Array.from({ length: 30 }, (_, idx) => {
        const dayOffset = 29 - idx;
        const dStart = new Date(todayStart.getTime() - dayOffset * 86400000);
        const dEnd = new Date(dStart.getTime() + 86400000);
        const dayChecks = checks.filter(
          (c) => c.checked_at >= dStart && c.checked_at < dEnd,
        );
        const dateStr = dStart.toISOString().slice(0, 10);
        if (dayChecks.length === 0) {
          return { date: dateStr, status: "NO_DATA" as const, avgMs: 0, checks: 0 };
        }
        const hasDown = dayChecks.some((c) => c.status === "DOWN");
        const hasDegraded = dayChecks.some((c) => c.status === "DEGRADED");
        const avgMs = Math.round(
          dayChecks.reduce((acc, c) => acc + c.latency_ms, 0) / dayChecks.length,
        );
        return {
          date: dateStr,
          status: hasDown ? ("DOWN" as const) : hasDegraded ? ("DEGRADED" as const) : ("UP" as const),
          avgMs,
          checks: dayChecks.length,
        };
      });

      const recentSeries = checks.slice(-18).map((c) => ({
        time: c.checked_at.toISOString().slice(5, 16).replace("T", " "),
        ms: c.latency_ms,
        status: c.status,
        code: c.status_code,
      }));

      return {
        id: m.id,
        name: m.name,
        slug: m.slug,
        url: m.url,
        groupName: m.group_name,
        currentStatus: latest?.status ?? "UP",
        lastStatusCode: latest?.status_code ?? 200,
        lastLatencyMs: latest?.latency_ms ?? 0,
        lastCheckedAt: latest?.checked_at.toISOString() ?? m.created_at.toISOString(),
        lastError: latest?.error_message ?? null,
        uptimePct,
        p50Ms,
        p95Ms,
        dailyBars,
        recentSeries,
      };
    });

    const activeIncidents = incidentsRes.rows.filter((i) => i.status !== "RESOLVED");
    const anyDown = monitors.some((m) => m.currentStatus === "DOWN");
    const anyDegraded =
      monitors.some((m) => m.currentStatus === "DEGRADED") || activeIncidents.length > 0;
    const overallStatus = anyDown ? "OUTAGE" : anyDegraded ? "DEGRADED" : "OPERATIONAL";

    const overallUptime =
      monitors.length > 0
        ? Number(
            (monitors.reduce((s, m) => s + m.uptimePct, 0) / monitors.length).toFixed(2),
          )
        : 100;

    const avgP95 =
      monitors.length > 0
        ? Math.round(monitors.reduce((s, m) => s + m.p95Ms, 0) / monitors.length)
        : 0;

    return NextResponse.json({
      overallStatus,
      overallUptime,
      avgP95,
      monitorCount: monitors.length,
      operator: session,
      monitors,
      incidents: incidentsRes.rows.map((i) => ({
        id: i.id,
        monitorId: i.monitor_id,
        monitorName: i.monitor_name,
        title: i.title,
        severity: i.severity,
        status: i.status,
        startedAt: i.started_at.toISOString(),
        resolvedAt: i.resolved_at?.toISOString() ?? null,
        updates: (updatesByIncident.get(i.id) ?? []).map((u) => ({
          id: u.id,
          status: u.status,
          message: u.message,
          authorName: u.author_name,
          createdAt: u.created_at.toISOString(),
        })),
      })),
    });
  } catch (err) {
    console.error("[pulse] status error:", err);
    return NextResponse.json(
      { error: "Failed to load status telemetry" },
      { status: 500 },
    );
  }
}

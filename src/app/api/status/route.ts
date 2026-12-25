import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";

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

    const monitorsRes = await db.query<{
      id: number;
      name: string;
      slug: string;
      url: string;
      group_name: string;
      created_at: Date;
    }>("SELECT id, name, slug, url, group_name, created_at FROM monitors WHERE active = TRUE ORDER BY id ASC");

    const checksRes = await db.query<{
      id: number;
      monitor_id: number;
      status: "UP" | "DEGRADED" | "DOWN";
      status_code: number | null;
      latency_ms: number;
      error_message: string | null;
      server_header: string | null;
      checked_at: Date;
    }>(
      `SELECT id, monitor_id, status, status_code, latency_ms, error_message, server_header, checked_at
       FROM check_results
       ORDER BY checked_at ASC`,
    );

    const checksByMonitor = new Map<number, typeof checksRes.rows>();
    for (const c of checksRes.rows) {
      const list = checksByMonitor.get(c.monitor_id) ?? [];
      list.push(c);
      checksByMonitor.set(c.monitor_id, list);
    }

    const monitors = monitorsRes.rows.map((m) => {
      const checks = checksByMonitor.get(m.id) ?? [];
      const latest = checks[checks.length - 1] ?? null;
      const total = checks.length;
      const upCount = checks.filter((c) => c.status !== "DOWN").length;
      const uptimePct = total > 0 ? Number(((upCount / total) * 100).toFixed(2)) : 100;
      const latencies = checks.map((c) => c.latency_ms);
      const p50Ms = computePercentile(latencies, 50);
      const p95Ms = computePercentile(latencies, 95);

      // Show up to last 30 REAL recorded checks (left-padded with EMPTY slots so no fake history is ever fabricated)
      const recent30 = checks.slice(-30);
      const emptyPadCount = Math.max(0, 30 - recent30.length);
      const historyBars = [
        ...Array.from({ length: emptyPadCount }, (_, i) => ({
          id: `empty-${i}`,
          status: "EMPTY" as const,
          latencyMs: 0,
          statusCode: null as number | null,
          checkedAt: null as string | null,
          errorMessage: null as string | null,
        })),
        ...recent30.map((c) => ({
          id: String(c.id),
          status: c.status,
          latencyMs: c.latency_ms,
          statusCode: c.status_code,
          checkedAt: c.checked_at.toISOString(),
          errorMessage: c.error_message,
        })),
      ];

      const recentSeries = checks.slice(-24).map((c) => ({
        time: c.checked_at.toISOString().slice(11, 19),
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
        lastStatusCode: latest?.status_code ?? null,
        lastLatencyMs: latest?.latency_ms ?? 0,
        lastCheckedAt: latest?.checked_at.toISOString() ?? m.created_at.toISOString(),
        lastError: latest?.error_message ?? null,
        serverHeader: latest?.server_header ?? null,
        totalChecks: total,
        uptimePct,
        p50Ms,
        p95Ms,
        historyBars,
        recentSeries,
      };
    });

    const anyDown = monitors.some((m) => m.currentStatus === "DOWN");
    const anyDegraded = monitors.some((m) => m.currentStatus === "DEGRADED");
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

    const totalProbes = checksRes.rows.length;

    return NextResponse.json({
      overallStatus,
      overallUptime,
      avgP95,
      monitorCount: monitors.length,
      totalProbes,
      monitors,
    });
  } catch (err) {
    console.error("[pulse] status error:", err);
    return NextResponse.json(
      { error: "Failed to load status telemetry" },
      { status: 500 },
    );
  }
}

import { getPool } from "./db";

export function validatePublicHttpsUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Only public https:// endpoints are supported." };
    }
    const host = parsed.hostname.toLowerCase();
    const blockedHosts = [
      "localhost",
      "127.0.0.1",
      "0.0.0.0",
      "::1",
      "169.254.169.254",
      "metadata.google.internal",
    ];
    if (
      blockedHosts.includes(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^127\./.test(host)
    ) {
      return { ok: false, error: "Private or local network addresses cannot be monitored." };
    }
    return { ok: true, url: parsed.toString().replace(/\/$/, "") };
  } catch {
    return { ok: false, error: "Please enter a valid https:// URL." };
  }
}

export interface LiveCheckOutcome {
  monitorId: number;
  status: "UP" | "DEGRADED" | "DOWN";
  statusCode: number | null;
  latencyMs: number;
  errorMessage: string | null;
  checkedAt: string;
}

export async function probeAndStoreMonitor(monitorId: number): Promise<LiveCheckOutcome> {
  const db = getPool();
  const { rows } = await db.query<{ id: number; url: string; expected_status: number }>(
    "SELECT id, url, expected_status FROM monitors WHERE id = $1",
    [monitorId],
  );
  const monitor = rows[0];
  if (!monitor) {
    throw new Error("Monitor not found");
  }

  const started = performance.now();
  let status: "UP" | "DEGRADED" | "DOWN" = "DOWN";
  let statusCode: number | null = null;
  let errorMessage: string | null = null;

  try {
    const res = await fetch(monitor.url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "PulseStatusMonitor/1.0 (+https://pulse-status.vercel.app)",
      },
    });
    statusCode = res.status;
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    if (res.status >= 200 && res.status < 400) {
      status = latencyMs > 1800 ? "DEGRADED" : "UP";
      if (status === "DEGRADED") {
        errorMessage = `Slow response (${latencyMs} ms)`;
      }
    } else {
      status = "DOWN";
      errorMessage = `HTTP ${res.status} ${res.statusText}`;
    }

    const inserted = await db.query<{ checked_at: Date }>(
      `INSERT INTO check_results (monitor_id, status, status_code, latency_ms, error_message)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING checked_at`,
      [monitor.id, status, statusCode, latencyMs, errorMessage],
    );

    return {
      monitorId: monitor.id,
      status,
      statusCode,
      latencyMs,
      errorMessage,
      checkedAt: inserted.rows[0].checked_at.toISOString(),
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    errorMessage = err instanceof Error ? err.message.slice(0, 160) : "Request failed";
    const inserted = await db.query<{ checked_at: Date }>(
      `INSERT INTO check_results (monitor_id, status, status_code, latency_ms, error_message)
       VALUES ($1, 'DOWN', NULL, $2, $3)
       RETURNING checked_at`,
      [monitor.id, latencyMs, errorMessage],
    );
    return {
      monitorId: monitor.id,
      status: "DOWN",
      statusCode: null,
      latencyMs,
      errorMessage,
      checkedAt: inserted.rows[0].checked_at.toISOString(),
    };
  }
}

export async function probeAllActiveMonitors(): Promise<LiveCheckOutcome[]> {
  const db = getPool();
  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM monitors WHERE active = TRUE ORDER BY id ASC",
  );
  return Promise.all(rows.map((r) => probeAndStoreMonitor(r.id)));
}

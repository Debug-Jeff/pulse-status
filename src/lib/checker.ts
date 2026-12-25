import { getPool } from "./db";
import { probeUrl, validatePublicHttpsUrl, type ProbeResult } from "./probe";

export { validatePublicHttpsUrl };

export interface LiveCheckOutcome extends ProbeResult {
  monitorId: number;
}

export async function probeAndStoreMonitor(monitorId: number): Promise<LiveCheckOutcome> {
  const db = getPool();
  const { rows } = await db.query<{ id: number; url: string }>(
    "SELECT id, url FROM monitors WHERE id = $1",
    [monitorId],
  );
  const monitor = rows[0];
  if (!monitor) {
    throw new Error("Monitor not found");
  }

  const res = await probeUrl(monitor.url);
  const inserted = await db.query<{ checked_at: Date }>(
    `INSERT INTO check_results (monitor_id, status, status_code, latency_ms, error_message, server_header)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING checked_at`,
    [monitor.id, res.status, res.statusCode, res.latencyMs, res.errorMessage, res.serverHeader],
  );

  return {
    ...res,
    monitorId: monitor.id,
    checkedAt: inserted.rows[0].checked_at.toISOString(),
  };
}

export async function probeAllActiveMonitors(): Promise<LiveCheckOutcome[]> {
  const db = getPool();
  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM monitors WHERE active = TRUE ORDER BY id ASC",
  );
  return Promise.all(rows.map((r) => probeAndStoreMonitor(r.id)));
}

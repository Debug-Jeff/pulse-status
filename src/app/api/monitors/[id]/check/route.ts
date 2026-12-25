import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";
import { probeAndStoreMonitor } from "@/lib/checker";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const monitorId = Number(id);
  if (!Number.isInteger(monitorId)) {
    return NextResponse.json({ error: "Invalid monitor ID" }, { status: 400 });
  }

  await ensureDbReady();
  const db = getPool();

  // Soft 5-second per-monitor cooldown to prevent rapid double-click spam
  const recent = await db.query<{ checked_at: Date }>(
    `SELECT checked_at FROM check_results
     WHERE monitor_id = $1 AND checked_at > NOW() - INTERVAL '5 seconds'
     LIMIT 1`,
    [monitorId],
  );
  if (recent.rows.length > 0) {
    return NextResponse.json(
      { error: "Checked just moments ago — wait a few seconds before probing again." },
      { status: 429 },
    );
  }

  const result = await probeAndStoreMonitor(monitorId);
  return NextResponse.json(result);
}

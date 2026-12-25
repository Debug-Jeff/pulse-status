import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";
import { probeAllActiveMonitors } from "@/lib/checker";

export async function POST() {
  await ensureDbReady();
  const db = getPool();

  const recent = await db.query<{ checked_at: Date }>(
    `SELECT checked_at FROM check_results
     WHERE checked_at > NOW() - INTERVAL '8 seconds'
     LIMIT 1`,
  );
  if (recent.rows.length > 0) {
    return NextResponse.json(
      { error: "Fleet was probed just a few seconds ago. Try again in a moment." },
      { status: 429 },
    );
  }

  const results = await probeAllActiveMonitors();
  return NextResponse.json({ checked: results.length, results });
}

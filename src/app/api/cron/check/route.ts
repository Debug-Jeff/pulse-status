import { NextResponse } from "next/server";
import { ensureDbReady } from "@/lib/db";
import { probeAllActiveMonitors } from "@/lib/checker";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureDbReady();
  const results = await probeAllActiveMonitors();
  return NextResponse.json({ ok: true, checked: results.length, timestamp: new Date().toISOString() });
}

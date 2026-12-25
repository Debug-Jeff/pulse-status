import { NextResponse } from "next/server";
import { ensureDbReady } from "@/lib/db";
import { getOperatorSession } from "@/lib/auth";
import { probeAllActiveMonitors } from "@/lib/checker";

export async function POST() {
  const session = await getOperatorSession();
  if (!session) {
    return NextResponse.json({ error: "Operator sign-in required." }, { status: 401 });
  }

  await ensureDbReady();
  const results = await probeAllActiveMonitors();
  return NextResponse.json({ checked: results.length, results });
}

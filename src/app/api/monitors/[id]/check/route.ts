import { NextResponse } from "next/server";
import { ensureDbReady } from "@/lib/db";
import { getOperatorSession } from "@/lib/auth";
import { probeAndStoreMonitor } from "@/lib/checker";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getOperatorSession();
  if (!session) {
    return NextResponse.json({ error: "Operator sign-in required." }, { status: 401 });
  }

  const { id } = await context.params;
  const monitorId = Number(id);
  if (!Number.isInteger(monitorId)) {
    return NextResponse.json({ error: "Invalid monitor ID" }, { status: 400 });
  }

  await ensureDbReady();
  const result = await probeAndStoreMonitor(monitorId);
  return NextResponse.json(result);
}

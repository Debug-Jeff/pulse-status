import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";
import { getOperatorSession } from "@/lib/auth";

export async function DELETE(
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
  const db = getPool();
  await db.query("DELETE FROM monitors WHERE id = $1", [monitorId]);
  return NextResponse.json({ ok: true });
}

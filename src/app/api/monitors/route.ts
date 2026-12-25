import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";
import { getOperatorSession } from "@/lib/auth";
import { probeAndStoreMonitor, validatePublicHttpsUrl } from "@/lib/checker";

export async function POST(req: Request) {
  const session = await getOperatorSession();
  if (!session) {
    return NextResponse.json({ error: "Operator sign-in required." }, { status: 401 });
  }

  await ensureDbReady();
  const body = (await req.json()) as { name?: string; url?: string; groupName?: string };
  const name = (body.name ?? "").trim();
  const groupName = (body.groupName ?? "Custom Endpoints").trim() || "Custom Endpoints";

  if (name.length < 2 || name.length > 60) {
    return NextResponse.json({ error: "Service name must be 2–60 characters." }, { status: 400 });
  }

  const urlCheck = validatePublicHttpsUrl(body.url ?? "");
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.error }, { status: 400 });
  }

  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") +
    "-" +
    Math.random().toString(36).slice(2, 6);

  const db = getPool();
  const inserted = await db.query<{ id: number }>(
    `INSERT INTO monitors (name, slug, url, group_name)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [name, slug, urlCheck.url, groupName],
  );

  const check = await probeAndStoreMonitor(inserted.rows[0].id);
  return NextResponse.json({ id: inserted.rows[0].id, slug, check }, { status: 201 });
}

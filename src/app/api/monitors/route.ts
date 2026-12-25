import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";
import { probeAndStoreMonitor, validatePublicHttpsUrl } from "@/lib/checker";

export async function POST(req: Request) {
  await ensureDbReady();
  const db = getPool();

  const countRes = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM monitors");
  if (Number(countRes.rows[0]?.count ?? 0) >= 18) {
    return NextResponse.json(
      { error: "Public board limit (18 monitors) reached." },
      { status: 400 },
    );
  }

  const body = (await req.json()) as { name?: string; url?: string; groupName?: string };
  const urlCheck = validatePublicHttpsUrl(body.url ?? "");
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.error }, { status: 400 });
  }

  const hostname = new URL(urlCheck.url).hostname.replace(/^www\./, "");
  const name = (body.name ?? "").trim() || hostname;
  const groupName = (body.groupName ?? "Public Endpoints").trim() || "Public Endpoints";

  if (name.length < 2 || name.length > 60) {
    return NextResponse.json({ error: "Service name must be 2–60 characters." }, { status: 400 });
  }

  // Prevent duplicate URL entries
  const existing = await db.query<{ id: number }>(
    "SELECT id FROM monitors WHERE LOWER(url) = LOWER($1)",
    [urlCheck.url],
  );
  if (existing.rows[0]) {
    const check = await probeAndStoreMonitor(existing.rows[0].id);
    return NextResponse.json({ id: existing.rows[0].id, alreadyTracked: true, check });
  }

  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") +
    "-" +
    Math.random().toString(36).slice(2, 6);

  const inserted = await db.query<{ id: number }>(
    `INSERT INTO monitors (name, slug, url, group_name)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [name, slug, urlCheck.url, groupName],
  );

  const check = await probeAndStoreMonitor(inserted.rows[0].id);
  return NextResponse.json({ id: inserted.rows[0].id, slug, check }, { status: 201 });
}

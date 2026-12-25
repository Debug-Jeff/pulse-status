import { NextResponse } from "next/server";
import { ensureDbReady, getPool } from "@/lib/db";
import { getOperatorSession } from "@/lib/auth";

export async function POST(req: Request) {
  const session = await getOperatorSession();
  if (!session) {
    return NextResponse.json({ error: "Operator sign-in required." }, { status: 401 });
  }

  await ensureDbReady();
  const body = (await req.json()) as {
    incidentId?: number;
    monitorId?: number | null;
    title?: string;
    severity?: "MINOR" | "MAJOR" | "MAINTENANCE";
    status?: "INVESTIGATING" | "IDENTIFIED" | "MONITORING" | "RESOLVED";
    message?: string;
  };

  const db = getPool();
  const status = body.status ?? "INVESTIGATING";
  const message = (body.message ?? "").trim();
  if (!message) {
    return NextResponse.json({ error: "Update message is required." }, { status: 400 });
  }

  if (body.incidentId) {
    await db.query(
      `UPDATE incidents
       SET status = $1,
           resolved_at = CASE WHEN $1 = 'RESOLVED' THEN NOW() ELSE NULL END
       WHERE id = $2`,
      [status, body.incidentId],
    );
    await db.query(
      `INSERT INTO incident_updates (incident_id, status, message, author_name)
       VALUES ($1, $2, $3, $4)`,
      [body.incidentId, status, message, session.name],
    );
    return NextResponse.json({ ok: true, id: body.incidentId });
  }

  const title = (body.title ?? "").trim();
  if (title.length < 3) {
    return NextResponse.json({ error: "Incident title is required." }, { status: 400 });
  }
  const severity = body.severity ?? "MINOR";

  const created = await db.query<{ id: number }>(
    `INSERT INTO incidents (monitor_id, title, severity, status, resolved_at)
     VALUES ($1, $2, $3, $4, CASE WHEN $4 = 'RESOLVED' THEN NOW() ELSE NULL END)
     RETURNING id`,
    [body.monitorId ?? null, title, severity, status],
  );
  await db.query(
    `INSERT INTO incident_updates (incident_id, status, message, author_name)
     VALUES ($1, $2, $3, $4)`,
    [created.rows[0].id, status, message, session.name],
  );
  return NextResponse.json({ ok: true, id: created.rows[0].id }, { status: 201 });
}

import { NextResponse } from "next/server";
import { probeUrl, validatePublicHttpsUrl } from "@/lib/probe";

export async function POST(req: Request) {
  const body = (await req.json()) as { url?: string };
  const check = validatePublicHttpsUrl(body.url ?? "");
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }
  const result = await probeUrl(check.url);
  return NextResponse.json(result);
}

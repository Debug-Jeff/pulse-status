import { NextResponse } from "next/server";
import { clearOperatorCookie, getOperatorSession, setOperatorCookie } from "@/lib/auth";

export async function GET() {
  const session = await getOperatorSession();
  return NextResponse.json({ operator: session });
}

export async function POST() {
  const operator = {
    name: "On-Call Operator",
    role: "OPERATOR" as const,
    email: "ops@pulse.demo",
  };
  await setOperatorCookie(operator);
  return NextResponse.json({ ok: true, operator });
}

export async function DELETE() {
  await clearOperatorCookie();
  return NextResponse.json({ ok: true });
}

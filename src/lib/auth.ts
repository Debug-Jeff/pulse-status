import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export interface OperatorSession {
  name: string;
  role: "OPERATOR";
  email: string;
}

const COOKIE_NAME = "pulse_demo_session";

function getSecret(): string {
  return process.env.SESSION_SECRET || process.env.CRON_SECRET || "pulse-demo-hmac-secret-2026";
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export function encodeSession(session: OperatorSession): string {
  const data = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function decodeSession(token: string | undefined): OperatorSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = sign(data);
  try {
    if (
      sig.length !== expected.length ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    ) {
      return null;
    }
    return JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as OperatorSession;
  } catch {
    return null;
  }
}

export async function getOperatorSession(): Promise<OperatorSession | null> {
  const store = await cookies();
  return decodeSession(store.get(COOKIE_NAME)?.value);
}

export async function setOperatorCookie(session: OperatorSession): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, encodeSession(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearOperatorCookie(): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

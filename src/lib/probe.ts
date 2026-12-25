export function validatePublicHttpsUrl(
  rawUrl: string,
): { ok: true; url: string } | { ok: false; error: string } {
  try {
    const trimmed = rawUrl.trim();
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Only public https:// URLs can be checked." };
    }
    const host = parsed.hostname.toLowerCase();
    const blockedHosts = [
      "localhost",
      "127.0.0.1",
      "0.0.0.0",
      "::1",
      "169.254.169.254",
      "metadata.google.internal",
    ];
    if (
      blockedHosts.includes(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      !host.includes(".") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^127\./.test(host)
    ) {
      return { ok: false, error: "Private or local network addresses are blocked." };
    }
    return { ok: true, url: parsed.toString().replace(/\/$/, "") };
  } catch {
    return { ok: false, error: "Enter a valid public domain or https:// URL." };
  }
}

export interface ProbeResult {
  url: string;
  finalUrl: string;
  status: "UP" | "DEGRADED" | "DOWN";
  statusCode: number | null;
  latencyMs: number;
  errorMessage: string | null;
  serverHeader: string | null;
  cacheHeader: string | null;
  contentType: string | null;
  checkedAt: string;
}

export async function probeUrl(url: string): Promise<ProbeResult> {
  const started = performance.now();
  const checkedAt = new Date().toISOString();

  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "PulseUptimeMonitor/2.0",
        Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
      },
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const statusCode = res.status;

    let status: "UP" | "DEGRADED" | "DOWN" = "DOWN";
    let errorMessage: string | null = null;

    if (statusCode >= 200 && statusCode < 400) {
      status = latencyMs > 2500 ? "DEGRADED" : "UP";
      if (status === "DEGRADED") {
        errorMessage = `Elevated latency (${latencyMs} ms)`;
      }
    } else {
      status = "DOWN";
      errorMessage = `HTTP ${statusCode} ${res.statusText}`;
    }

    return {
      url,
      finalUrl: res.url || url,
      status,
      statusCode,
      latencyMs,
      errorMessage,
      serverHeader: res.headers.get("server") || res.headers.get("x-powered-by"),
      cacheHeader:
        res.headers.get("x-vercel-cache") ||
        res.headers.get("cf-cache-status") ||
        res.headers.get("x-nf-request-id")?.slice(0, 8) ||
        null,
      contentType: res.headers.get("content-type")?.split(";")[0] ?? null,
      checkedAt,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return {
      url,
      finalUrl: url,
      status: "DOWN",
      statusCode: null,
      latencyMs,
      errorMessage: err instanceof Error ? err.message.slice(0, 140) : "Connection failed",
      serverHeader: null,
      cacheHeader: null,
      contentType: null,
      checkedAt,
    };
  }
}

# Pulse — Live HTTP Uptime & Latency Monitor

A public, real-time HTTP uptime monitor and latency telemetry board backed by **PostgreSQL (Neon)** and **Next.js 15**.

## Features
- **100% Real Telemetry:** Every uptime percentage, latency measurement, and history bar comes directly from real server-side HTTP probes persisted in PostgreSQL—zero simulated history or fabricated incidents.
- **Live Endpoint Checker:** Test any public HTTPS URL on demand to inspect HTTP status code, latency (ms), server header, and cache status, or add it to the monitored board (with SSRF protection blocking private/loopback IP ranges).
- **On-Demand & Scheduled Probing:** Re-probe individual services or the entire fleet on demand (with cooldown protection), plus daily automated checks via Vercel Cron (`/api/cron/check`).

## Stack
Next.js 15 (App Router) · TypeScript · PostgreSQL (`pg` / Neon) · Recharts · Tailwind CSS

## License
MIT License. See [LICENSE](./LICENSE).

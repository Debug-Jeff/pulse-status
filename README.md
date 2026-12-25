# Pulse — Live Uptime & Status Page Monitor

A full-stack HTTP uptime monitor, latency telemetry dashboard, and public status page backed by **PostgreSQL (Neon)** and **Next.js 15**.

## Features
- **Public Read-Only Status Page (`/`):** Real-time system health summary, 30-day daily uptime bars, latency sparklines, p50/p95 telemetry, group filtering, and incident history timeline.
- **Live Server-Side Health Probing:** Executes real HTTP `GET` checks with SSRF protection (blocking private/loopback IP ranges), measuring response codes and latency in milliseconds and storing every check in PostgreSQL.
- **Operator Console (1-Click Demo Login):** Sign in as Demo Operator to trigger on-demand health checks across all services, add/remove HTTPS monitors, and publish or resolve incidents.
- **Scheduled Monitoring:** Automated `/api/cron/check` endpoint configured via Vercel Cron.

## Stack
Next.js 15 (App Router) · TypeScript · PostgreSQL (`pg` / Neon) · Recharts · Tailwind CSS

## License
MIT License. See [LICENSE](./LICENSE).

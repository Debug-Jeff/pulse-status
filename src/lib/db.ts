import { Pool } from "pg";
import { probeUrl } from "./probe";

let pool: Pool | null = null;
let initPromise: Promise<void> | null = null;

export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured");
    }
    const useSsl =
      connectionString.includes("neon.tech") ||
      connectionString.includes("sslmode=require") ||
      process.env.NODE_ENV === "production";
    pool = new Pool({
      connectionString,
      max: 5,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
}

const DEFAULT_MONITORS = [
  {
    name: "Second Crack Coffee",
    slug: "second-crack-coffee",
    url: "https://second-crack-coffee-seven.vercel.app",
    groupName: "Web & Full-Stack",
  },
  {
    name: "CritBoard",
    slug: "critboard",
    url: "https://critboard.vercel.app",
    groupName: "Web & Full-Stack",
  },
  {
    name: "CampusPass",
    slug: "campuspass",
    url: "https://campuspass-teal.vercel.app",
    groupName: "Web & Full-Stack",
  },
  {
    name: "Thibitisha",
    slug: "thibitisha",
    url: "https://thibitisha-seven.vercel.app",
    groupName: "Web & Full-Stack",
  },
  {
    name: "BoothCraft",
    slug: "boothcraft",
    url: "https://boothcraft-eight.vercel.app",
    groupName: "3D & Interactive",
  },
  {
    name: "Selene",
    slug: "selene",
    url: "https://selene-mu-olive.vercel.app",
    groupName: "3D & Interactive",
  },
  {
    name: "Space Orrery",
    slug: "space-orrery",
    url: "https://space-orrery-topaz.vercel.app",
    groupName: "3D & Interactive",
  },
  {
    name: "Halo",
    slug: "halo",
    url: "https://halo-speaker.vercel.app",
    groupName: "3D & Interactive",
  },
  {
    name: "Portfolio",
    slug: "portfolio-hub",
    url: "https://the-odessy-portfolio.netlify.app",
    groupName: "Core",
  },
];

export async function ensureDbReady(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const db = getPool();
      await db.query(`
        CREATE TABLE IF NOT EXISTS monitors (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          slug TEXT UNIQUE NOT NULL,
          url TEXT NOT NULL,
          group_name TEXT NOT NULL DEFAULT 'Services',
          expected_status INTEGER NOT NULL DEFAULT 200,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS check_results (
          id SERIAL PRIMARY KEY,
          monitor_id INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
          status TEXT NOT NULL CHECK (status IN ('UP', 'DEGRADED', 'DOWN')),
          status_code INTEGER,
          latency_ms INTEGER NOT NULL,
          error_message TEXT,
          server_header TEXT,
          checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE check_results ADD COLUMN IF NOT EXISTS server_header TEXT;

        CREATE INDEX IF NOT EXISTS idx_check_results_monitor_time
          ON check_results (monitor_id, checked_at DESC);

        CREATE TABLE IF NOT EXISTS pulse_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `);

      // One-time cleanup: purge any synthetic v1 backfilled rows & incidents so 100% of stored telemetry is real
      const migrated = await db.query<{ value: string }>(
        "SELECT value FROM pulse_meta WHERE key = 'real_telemetry_v2'",
      );

      if (migrated.rows.length === 0) {
        await db.query("DROP TABLE IF EXISTS incident_updates");
        await db.query("DROP TABLE IF EXISTS incidents");
        await db.query("DELETE FROM check_results");
        await db.query("DELETE FROM monitors");

        const insertedIds: { id: number; url: string }[] = [];
        for (const m of DEFAULT_MONITORS) {
          const ins = await db.query<{ id: number }>(
            `INSERT INTO monitors (name, slug, url, group_name)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, url = EXCLUDED.url, group_name = EXCLUDED.group_name
             RETURNING id`,
            [m.name, m.slug, m.url, m.groupName],
          );
          insertedIds.push({ id: ins.rows[0].id, url: m.url });
        }

        // Run REAL initial HTTP probes against every hosted site right now
        await Promise.all(
          insertedIds.map(async (item) => {
            const res = await probeUrl(item.url);
            await db.query(
              `INSERT INTO check_results (monitor_id, status, status_code, latency_ms, error_message, server_header)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [item.id, res.status, res.statusCode, res.latencyMs, res.errorMessage, res.serverHeader],
            );
          }),
        );

        await db.query(
          "INSERT INTO pulse_meta (key, value) VALUES ('real_telemetry_v2', NOW()::text) ON CONFLICT (key) DO NOTHING",
        );
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

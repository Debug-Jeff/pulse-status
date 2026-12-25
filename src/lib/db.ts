import { Pool } from "pg";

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

const SEED_MONITORS = [
  {
    name: "Second Crack Coffee",
    slug: "second-crack-coffee",
    url: "https://second-crack-coffee-seven.vercel.app",
    groupName: "Full-Stack Apps",
    baseLatency: 210,
  },
  {
    name: "CritBoard Workspace",
    slug: "critboard",
    url: "https://critboard.vercel.app",
    groupName: "Full-Stack Apps",
    baseLatency: 165,
  },
  {
    name: "Thibitisha Verifier",
    slug: "thibitisha",
    url: "https://thibitisha-seven.vercel.app",
    groupName: "Full-Stack Apps",
    baseLatency: 145,
  },
  {
    name: "BoothCraft 3D Studio",
    slug: "boothcraft",
    url: "https://boothcraft-eight.vercel.app",
    groupName: "3D & Interactive",
    baseLatency: 92,
  },
  {
    name: "Selene Lunar Engine",
    slug: "selene",
    url: "https://selene-mu-olive.vercel.app",
    groupName: "3D & Interactive",
    baseLatency: 88,
  },
  {
    name: "Mzigo — Last Courier",
    slug: "mzigo",
    url: "https://mzigo-hazel.vercel.app",
    groupName: "3D & Interactive",
    baseLatency: 96,
  },
  {
    name: "Halo Product Experience",
    slug: "halo",
    url: "https://halo-speaker.vercel.app",
    groupName: "3D & Interactive",
    baseLatency: 112,
  },
  {
    name: "Portfolio Edge Hub",
    slug: "portfolio-hub",
    url: "https://the-odessy-portfolio.netlify.app",
    groupName: "Core Edge",
    baseLatency: 74,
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
          checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_check_results_monitor_time
          ON check_results (monitor_id, checked_at DESC);

        CREATE TABLE IF NOT EXISTS incidents (
          id SERIAL PRIMARY KEY,
          monitor_id INTEGER REFERENCES monitors(id) ON DELETE SET NULL,
          title TEXT NOT NULL,
          severity TEXT NOT NULL CHECK (severity IN ('MINOR', 'MAJOR', 'MAINTENANCE')),
          status TEXT NOT NULL CHECK (status IN ('INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED')),
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          resolved_at TIMESTAMPTZ
        );

        CREATE TABLE IF NOT EXISTS incident_updates (
          id SERIAL PRIMARY KEY,
          incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
          status TEXT NOT NULL,
          message TEXT NOT NULL,
          author_name TEXT NOT NULL DEFAULT 'On-Call Operator',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      const { rows } = await db.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM monitors",
      );
      if (Number(rows[0]?.count ?? 0) === 0) {
        const now = Date.now();
        const monitorIds: Record<string, number> = {};

        for (const m of SEED_MONITORS) {
          const inserted = await db.query<{ id: number }>(
            `INSERT INTO monitors (name, slug, url, group_name, expected_status)
             VALUES ($1, $2, $3, $4, 200)
             ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
             RETURNING id`,
            [m.name, m.slug, m.url, m.groupName],
          );
          const monId = inserted.rows[0].id;
          monitorIds[m.slug] = monId;

          // Seed 30 days of deterministic realistic heartbeat history (2 checks/day)
          const values: string[] = [];
          const params: unknown[] = [];
          let pIdx = 1;

          for (let day = 29; day >= 0; day--) {
            for (let slot = 0; slot < 2; slot++) {
              const offsetMs = day * 86400000 - slot * 43200000 + (monId * 137000);
              const checkedAt = new Date(now - offsetMs);
              const jitter = ((day * 37 + monId * 19 + slot * 23) % 75) - 25;
              let latency = Math.max(42, m.baseLatency + jitter);
              let status: "UP" | "DEGRADED" | "DOWN" = "UP";
              let statusCode = 200;
              let err: string | null = null;

              // Realistic historical blip on Second Crack 6 days ago & CritBoard 14 days ago
              if (m.slug === "second-crack-coffee" && day === 6 && slot === 0) {
                status = "DEGRADED";
                latency = 1940;
                err = "Cold start spike during Neon database wake";
              } else if (m.slug === "critboard" && day === 14 && slot === 1) {
                status = "DEGRADED";
                latency = 1680;
                err = "Elevated TLS handshake latency in fra1";
              } else if (m.slug === "thibitisha" && day === 21 && slot === 0) {
                status = "DOWN";
                statusCode = 502;
                latency = 420;
                err = "Upstream FastAPI worker restart";
              }

              values.push(`($${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++})`);
              params.push(monId, status, statusCode, latency, err, checkedAt);
            }
          }

          await db.query(
            `INSERT INTO check_results (monitor_id, status, status_code, latency_ms, error_message, checked_at)
             VALUES ${values.join(", ")}`,
            params,
          );
        }

        // Seed 2 realistic resolved incidents
        const inc1 = await db.query<{ id: number }>(
          `INSERT INTO incidents (monitor_id, title, severity, status, started_at, resolved_at)
           VALUES ($1, $2, 'MINOR', 'RESOLVED', NOW() - INTERVAL '6 days', NOW() - INTERVAL '6 days' + INTERVAL '24 minutes')
           RETURNING id`,
          [monitorIds["second-crack-coffee"], "Elevated response time on Storefront API"],
        );
        await db.query(
          `INSERT INTO incident_updates (incident_id, status, message, author_name, created_at) VALUES
           ($1, 'INVESTIGATING', 'Detected p95 response times above 1,800 ms on /shop catalog queries.', 'Nairobi On-Call', NOW() - INTERVAL '6 days'),
           ($1, 'IDENTIFIED', 'Traced spike to serverless connection pool cold wake after idle window.', 'Nairobi On-Call', NOW() - INTERVAL '6 days' + INTERVAL '11 minutes'),
           ($1, 'RESOLVED', 'Enabled pooled connection keep-alive and confirmed latency returned below 250 ms.', 'Nairobi On-Call', NOW() - INTERVAL '6 days' + INTERVAL '24 minutes')`,
          [inc1.rows[0].id],
        );

        const inc2 = await db.query<{ id: number }>(
          `INSERT INTO incidents (monitor_id, title, severity, status, started_at, resolved_at)
           VALUES ($1, $2, 'MAINTENANCE', 'RESOLVED', NOW() - INTERVAL '14 days', NOW() - INTERVAL '14 days' + INTERVAL '18 minutes')
           RETURNING id`,
          [monitorIds["critboard"], "Auth cookie domain migration & read-only preview rollout"],
        );
        await db.query(
          `INSERT INTO incident_updates (incident_id, status, message, author_name, created_at) VALUES
           ($1, 'MONITORING', 'Deployed public read-only workspace mode and updated HTTPS session cookie configuration.', 'Release Bot', NOW() - INTERVAL '14 days'),
           ($1, 'RESOLVED', 'Verified zero auth errors across guest and demo operator login flows.', 'Release Bot', NOW() - INTERVAL '14 days' + INTERVAL '18 minutes')`,
          [inc2.rows[0].id],
        );
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

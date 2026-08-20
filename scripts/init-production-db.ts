import { spawnSync } from "node:child_process";
import pg from "pg";

const REQUIRED_CORE_TABLES = ["users", "sports_events", "user_bets"];
const databaseUrl = process.env.DATABASE_URL;
const { Pool } = pg;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be set");
}

const pool = new Pool({
  connectionString: databaseUrl,
  max: 1,
});

async function publicTables(): Promise<string[]> {
  const result = await pool.query<{ table_name: string }>(`
    SELECT table_name
      FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_type = 'BASE TABLE'
     ORDER BY table_name
  `);
  return result.rows.map((row) => row.table_name);
}

async function main() {
  const before = await publicTables();

  if (before.length > 0) {
    const complete = REQUIRED_CORE_TABLES.every((table) => before.includes(table));
    if (complete) {
      console.log("Database is already initialized; no changes made.");
      return;
    }
    throw new Error(
      `Refusing to initialize a partially populated database (${before.length} existing table(s)). ` +
      "Use a new empty Neon database or review it manually.",
    );
  }

  console.log("Initializing empty production database from shared/schema.ts...");
  const result = spawnSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["--no-install", "drizzle-kit", "push", "--force"],
    { stdio: "inherit", env: process.env },
  );
  if (result.status !== 0) {
    throw new Error(`Database initialization failed with exit code ${result.status ?? "unknown"}`);
  }

  const after = await publicTables();
  const missing = REQUIRED_CORE_TABLES.filter((table) => !after.includes(table));
  if (missing.length > 0) {
    throw new Error(`Database initialization did not create: ${missing.join(", ")}`);
  }
  console.log(`Database initialized successfully (${after.length} tables, no seed data).`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
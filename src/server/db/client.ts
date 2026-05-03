import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

const globalForDb = globalThis as typeof globalThis & {
  paperAgentPool?: Pool;
  paperAgentDb?: ReturnType<typeof drizzle<typeof schema>>;
};

function getDatabaseUrl() {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL is required");
  }

  return url;
}

export function getPool() {
  if (globalForDb.paperAgentPool) {
    return globalForDb.paperAgentPool;
  }

  const pool = new Pool({
    connectionString: getDatabaseUrl()
  });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.paperAgentPool = pool;
  }

  return pool;
}

export function getDb() {
  if (globalForDb.paperAgentDb) {
    return globalForDb.paperAgentDb;
  }

  const db = drizzle(getPool(), { schema });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.paperAgentDb = db;
  }

  return db;
}

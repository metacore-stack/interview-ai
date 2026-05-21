// Lazy Postgres connection. If DATABASE_URL is unset, exposes a sentinel
// "no DB" client and routes that need persistence return 503 cleanly. This
// keeps local dev / tests friction-free.

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Env } from "../env.js";
import * as schema from "./schema.js";

export type Database = PostgresJsDatabase<typeof schema>;

export interface DbHandle {
  enabled: boolean;
  db?: Database;
  close: () => Promise<void>;
}

export function createDb(env: Env): DbHandle {
  const url = env.DATABASE_URL?.trim();
  if (!url) {
    return { enabled: false, close: async () => {} };
  }
  const sql = postgres(url, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  const db = drizzle(sql, { schema });
  return {
    enabled: true,
    db,
    close: async () => {
      await sql.end({ timeout: 5 });
    },
  };
}

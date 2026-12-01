// Database access for the standalone deployment: Neon Postgres over its
// serverless HTTP driver (built for Vercel functions — no connection pool
// to manage). DATABASE_URL is the Neon connection string.
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add your Neon connection string in the Vercel project's Environment Variables (see README).",
    );
  }
  return drizzle(neon(url), { schema });
}

export type Db = ReturnType<typeof getDb>;

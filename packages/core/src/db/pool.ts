import pg from "pg";

const { Pool } = pg;
export type { PoolClient } from "pg";
export type Db = pg.Pool;

// NUMERIC comes back as string; keep it that way and convert explicitly.
// BIGINT (int8) -> string as well.

export function createPool(databaseUrl: string, max = 10): Db {
  const isLocal = /localhost|127\.0\.0\.1/.test(databaseUrl);
  return new Pool({
    connectionString: databaseUrl,
    max,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    idleTimeoutMillis: 30_000,
  });
}

export async function withTx<T>(db: Db, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

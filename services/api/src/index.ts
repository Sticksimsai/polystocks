import { createLogger, createPool, loadEnv, migrate } from "@polystocks/core";
import { buildApp } from "./app.js";

const log = createLogger("api");

async function main(): Promise<void> {
  const env = loadEnv();
  const db = createPool(env.DATABASE_URL, 10);
  await migrate(db, (m) => log.info(m));
  const app = await buildApp(env, db);
  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  for (const sig of ["SIGTERM", "SIGINT"] as const) {
    process.once(sig, async () => {
      await app.close();
      await db.end();
      process.exit(0);
    });
  }
}

main().catch((err) => {
  log.fatal({ err }, "api crashed");
  process.exit(1);
});

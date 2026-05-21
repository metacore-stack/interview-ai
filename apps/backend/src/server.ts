// Entry point. Reads env, builds the app, listens, handles graceful shutdown.

import { buildApp } from "./app.js";

async function main(): Promise<void> {
  const { app, env } = await buildApp();

  const shutdown = (signal: string) => {
    app.log.info({ signal }, "shutting down");
    void app
      .close()
      .then(() => process.exit(0))
      .catch((err) => {
        app.log.error({ err }, "shutdown failed");
        process.exit(1);
      });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  try {
    await app.listen({ port: env.PORT, host: env.HOST });
  } catch (err) {
    app.log.error({ err }, "listen failed");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("fatal:", err);
  process.exit(1);
});

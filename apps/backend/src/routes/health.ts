import type { FastifyInstance } from "fastify";

export interface HealthDeps {
  dbEnabled: boolean;
  version: string;
}

export async function healthRoutes(app: FastifyInstance, deps: HealthDeps) {
  app.get("/health", async () => ({
    ok: true,
    version: deps.version,
    db: deps.dbEnabled ? "configured" : "disabled",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  }));
}

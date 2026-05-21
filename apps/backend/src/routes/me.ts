import type { FastifyInstance } from "fastify";
import type { JwtVerifier } from "../auth/jwt.js";
import { requireAuth } from "../auth/middleware.js";

export interface MeDeps {
  verifier: JwtVerifier;
}

export async function meRoutes(app: FastifyInstance, deps: MeDeps) {
  app.get(
    "/api/me",
    { preHandler: requireAuth(deps.verifier) },
    async (req) => {
      const user = req.user;
      if (!user) return { error: "unauthorized" };
      return {
        sub: user.sub,
        email: user.email ?? null,
        role: user.role ?? "user",
        exp: user.exp,
      };
    },
  );
}

// Dev-only endpoints. Mount this plugin only when NODE_ENV=development.
// Lets you mint a JWT to call protected endpoints without standing up Supabase.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { signDevToken } from "../auth/sign.js";
import type { Env } from "../env.js";
import { badRequest } from "../lib/errors.js";

const TokenBody = z.object({
  sub: z.string().uuid(),
  email: z.string().email().optional(),
  ttlSeconds: z.number().int().positive().max(86_400).optional(),
});

export interface DevDeps {
  env: Env;
}

export async function devRoutes(app: FastifyInstance, deps: DevDeps) {
  app.post("/dev/token", async (req) => {
    const parsed = TokenBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw badRequest(parsed.error.issues.map((i) => i.message).join("; "));
    }
    const signInput: Parameters<typeof signDevToken>[0] = {
      secret: deps.env.JWT_SECRET,
      issuer: deps.env.JWT_ISSUER,
      audience: deps.env.JWT_AUDIENCE,
      subject: parsed.data.sub,
      ...(parsed.data.email !== undefined ? { email: parsed.data.email } : {}),
      ...(parsed.data.ttlSeconds !== undefined
        ? { ttlSeconds: parsed.data.ttlSeconds }
        : {}),
    };
    const token = await signDevToken(signInput);
    return { token, expires_in: parsed.data.ttlSeconds ?? 3600 };
  });
}

import type { FastifyReply, FastifyRequest } from "fastify";
import { unauthorized } from "../lib/errors.js";
import type { AppJwt, JwtVerifier } from "./jwt.js";

declare module "fastify" {
  interface FastifyRequest {
    user?: AppJwt;
  }
}

const BEARER = /^Bearer\s+(.+)$/i;

export function requireAuth(verifier: JwtVerifier) {
  return async function preHandler(req: FastifyRequest, _reply: FastifyReply) {
    const header = req.headers.authorization;
    if (!header) throw unauthorized("missing Authorization header");
    const match = BEARER.exec(header);
    if (!match || !match[1]) throw unauthorized("malformed Authorization header");
    try {
      const claims = await verifier.verify(match[1]);
      req.user = claims;
    } catch (err) {
      throw unauthorized(`invalid token: ${(err as Error).message}`);
    }
  };
}

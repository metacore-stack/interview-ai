// HS256 JWT verification. Same algorithm Supabase uses for its access tokens,
// so in production you point JWT_SECRET at your Supabase project's JWT secret
// and tokens issued by Supabase Auth pass straight through.

import { jwtVerify, type JWTPayload } from "jose";

export interface AppJwt {
  sub: string;
  email?: string;
  role?: string;
  iat: number;
  exp: number;
}

export interface JwtVerifier {
  verify: (token: string) => Promise<AppJwt>;
}

export interface JwtVerifierOptions {
  secret: string;
  issuer: string;
  audience: string;
}

function toBytes(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

function narrow(p: JWTPayload): AppJwt {
  if (typeof p.sub !== "string" || p.sub.length === 0) {
    throw new Error("missing sub");
  }
  if (typeof p.iat !== "number" || typeof p.exp !== "number") {
    throw new Error("missing iat/exp");
  }
  const out: AppJwt = { sub: p.sub, iat: p.iat, exp: p.exp };
  if (typeof p.email === "string") out.email = p.email;
  if (typeof p.role === "string") out.role = p.role;
  return out;
}

export function createJwtVerifier(opts: JwtVerifierOptions): JwtVerifier {
  const keyBytes = toBytes(opts.secret);
  return {
    async verify(token: string): Promise<AppJwt> {
      const { payload } = await jwtVerify(token, keyBytes, {
        algorithms: ["HS256"],
        issuer: opts.issuer,
        audience: opts.audience,
      });
      return narrow(payload);
    },
  };
}

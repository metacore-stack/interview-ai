// Dev-only token signing helper. Used by tests + the /dev/token endpoint that
// only mounts in NODE_ENV=development. Production tokens come from Supabase.

import { SignJWT } from "jose";

export interface SignInput {
  secret: string;
  issuer: string;
  audience: string;
  subject: string;
  email?: string;
  ttlSeconds?: number;
}

export async function signDevToken(input: SignInput): Promise<string> {
  const ttl = input.ttlSeconds ?? 60 * 60;
  const builder = new SignJWT({
    ...(input.email !== undefined ? { email: input.email } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(input.subject)
    .setIssuer(input.issuer)
    .setAudience(input.audience)
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`);
  return builder.sign(new TextEncoder().encode(input.secret));
}

import { describe, expect, it } from "vitest";
import { createJwtVerifier } from "../src/auth/jwt.js";
import { signDevToken } from "../src/auth/sign.js";

const SECRET = "a".repeat(40);
const ISSUER = "ic-test";
const AUDIENCE = "ic-extension";

describe("JWT verify", () => {
  it("accepts a valid token signed with the same secret/iss/aud", async () => {
    const token = await signDevToken({
      secret: SECRET,
      issuer: ISSUER,
      audience: AUDIENCE,
      subject: "11111111-1111-1111-1111-111111111111",
      email: "user@example.com",
    });
    const v = createJwtVerifier({
      secret: SECRET,
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    const claims = await v.verify(token);
    expect(claims.sub).toBe("11111111-1111-1111-1111-111111111111");
    expect(claims.email).toBe("user@example.com");
  });

  it("rejects a token with the wrong secret", async () => {
    const token = await signDevToken({
      secret: SECRET,
      issuer: ISSUER,
      audience: AUDIENCE,
      subject: "u1",
    });
    const v = createJwtVerifier({
      secret: "z".repeat(40),
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    await expect(v.verify(token)).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    const token = await signDevToken({
      secret: SECRET,
      issuer: ISSUER,
      audience: AUDIENCE,
      subject: "u1",
      ttlSeconds: 1,
    });
    await new Promise((r) => setTimeout(r, 1500));
    const v = createJwtVerifier({
      secret: SECRET,
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    await expect(v.verify(token)).rejects.toThrow();
  });

  it("rejects a token with the wrong audience", async () => {
    const token = await signDevToken({
      secret: SECRET,
      issuer: ISSUER,
      audience: "other-aud",
      subject: "u1",
    });
    const v = createJwtVerifier({
      secret: SECRET,
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    await expect(v.verify(token)).rejects.toThrow();
  });

  it("rejects garbage", async () => {
    const v = createJwtVerifier({
      secret: SECRET,
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    await expect(v.verify("not.a.jwt")).rejects.toThrow();
  });
});

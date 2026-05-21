import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";

const BASE = {
  JWT_SECRET: "a".repeat(40),
};

describe("loadEnv", () => {
  it("requires JWT_SECRET", () => {
    expect(() => loadEnv({} as NodeJS.ProcessEnv)).toThrow(/JWT_SECRET/);
  });

  it("rejects short JWT_SECRET", () => {
    expect(() => loadEnv({ JWT_SECRET: "too-short" } as NodeJS.ProcessEnv)).toThrow(
      />= 32 chars/,
    );
  });

  it("defaults are applied", () => {
    const env = loadEnv(BASE as NodeJS.ProcessEnv);
    expect(env.PORT).toBe(3000);
    expect(env.HOST).toBe("127.0.0.1");
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.JWT_ISSUER).toBe("ic-dev");
    expect(env.OPENAI_TRIGGER_MODEL).toBe("gpt-4o-mini");
    expect(env.OPENAI_ANSWER_MODEL).toBe("gpt-4.1");
    expect(env.CORS_ORIGINS_LIST).toContain("http://localhost:5173");
  });

  it("coerces numeric env vars from strings", () => {
    const env = loadEnv({
      ...BASE,
      PORT: "4444",
      RATE_LIMIT_RPM: "120",
    } as NodeJS.ProcessEnv);
    expect(env.PORT).toBe(4444);
    expect(env.RATE_LIMIT_RPM).toBe(120);
  });

  it("parses CORS_ORIGINS into a list", () => {
    const env = loadEnv({
      ...BASE,
      CORS_ORIGINS: "https://a.com, https://b.com ,https://c.com",
    } as NodeJS.ProcessEnv);
    expect(env.CORS_ORIGINS_LIST).toEqual([
      "https://a.com",
      "https://b.com",
      "https://c.com",
    ]);
  });

  it("rejects unknown NODE_ENV", () => {
    expect(() =>
      loadEnv({ ...BASE, NODE_ENV: "staging" } as NodeJS.ProcessEnv),
    ).toThrow();
  });
});

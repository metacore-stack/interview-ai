import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/lib/rate-limit.js";

describe("rate limiter", () => {
  it("allows up to maxHits then blocks", () => {
    let t = 0;
    const rl = createRateLimiter({ windowMs: 1000, maxHits: 3, now: () => t });
    expect(rl.check("u1").allowed).toBe(true);
    expect(rl.check("u1").allowed).toBe(true);
    expect(rl.check("u1").allowed).toBe(true);
    expect(rl.check("u1").allowed).toBe(false);
  });

  it("rolls the window forward over time", () => {
    let t = 0;
    const rl = createRateLimiter({ windowMs: 1000, maxHits: 2, now: () => t });
    rl.check("u1");
    rl.check("u1");
    expect(rl.check("u1").allowed).toBe(false);
    t += 1001;
    expect(rl.check("u1").allowed).toBe(true);
  });

  it("isolates buckets per key", () => {
    let t = 0;
    const rl = createRateLimiter({ windowMs: 1000, maxHits: 1, now: () => t });
    expect(rl.check("a").allowed).toBe(true);
    expect(rl.check("b").allowed).toBe(true);
    expect(rl.check("a").allowed).toBe(false);
    expect(rl.check("b").allowed).toBe(false);
  });

  it("reset clears one bucket only", () => {
    let t = 0;
    const rl = createRateLimiter({ windowMs: 1000, maxHits: 1, now: () => t });
    rl.check("a");
    rl.check("b");
    rl.reset("a");
    expect(rl.check("a").allowed).toBe(true);
    expect(rl.check("b").allowed).toBe(false);
  });

  it("returns informative remaining + resetMs", () => {
    let t = 1000;
    const rl = createRateLimiter({ windowMs: 1000, maxHits: 2, now: () => t });
    const r1 = rl.check("k");
    expect(r1.remaining).toBe(1);
    rl.check("k");
    const r3 = rl.check("k");
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
    expect(r3.resetMs).toBeGreaterThan(0);
  });
});

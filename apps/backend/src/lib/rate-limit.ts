// In-memory sliding-window rate limiter, keyed by an arbitrary string
// (typically the user id). Phase 2 only — Phase 5 swaps this for Redis-backed
// implementation behind the same interface.

export interface RateLimiter {
  check: (key: string) => { allowed: boolean; remaining: number; resetMs: number };
  reset: (key: string) => void;
  clear: () => void;
}

interface Bucket {
  timestamps: number[];
}

interface Options {
  windowMs: number;
  maxHits: number;
  now?: () => number;
}

export function createRateLimiter(opts: Options): RateLimiter {
  const buckets = new Map<string, Bucket>();
  const now = opts.now ?? (() => Date.now());

  return {
    check(key: string) {
      const t = now();
      const cutoff = t - opts.windowMs;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { timestamps: [] };
        buckets.set(key, bucket);
      }
      bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
      if (bucket.timestamps.length >= opts.maxHits) {
        const oldest = bucket.timestamps[0] ?? t;
        return {
          allowed: false,
          remaining: 0,
          resetMs: Math.max(0, oldest + opts.windowMs - t),
        };
      }
      bucket.timestamps.push(t);
      return {
        allowed: true,
        remaining: opts.maxHits - bucket.timestamps.length,
        resetMs: opts.windowMs,
      };
    },
    reset(key: string) {
      buckets.delete(key);
    },
    clear() {
      buckets.clear();
    },
  };
}

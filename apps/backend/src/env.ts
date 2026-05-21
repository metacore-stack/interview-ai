// Strongly-typed env loaded once at startup. Fails loudly with a single error
// listing every missing/invalid key, never silently substitutes defaults for
// security-critical values.

import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().nonnegative().default(3000),
  HOST: z.string().default("127.0.0.1"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be >= 32 chars"),
  JWT_ISSUER: z.string().default("ic-dev"),
  JWT_AUDIENCE: z.string().default("ic-extension"),

  DATABASE_URL: z.string().optional(),

  DEEPGRAM_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_TRIGGER_MODEL: z.string().default("gpt-4o-mini"),
  OPENAI_ANSWER_MODEL: z.string().default("gpt-4.1"),

  RATE_LIMIT_RPM: z.coerce.number().int().positive().default(60),
  WS_SESSION_LIMIT_PER_USER: z.coerce.number().int().positive().default(2),

  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173,http://127.0.0.1:5173"),
});

export type Env = z.infer<typeof schema> & { CORS_ORIGINS_LIST: string[] };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`,
    );
    throw new Error(`Invalid environment:\n${lines.join("\n")}`);
  }
  const data = parsed.data;
  return {
    ...data,
    CORS_ORIGINS_LIST: data.CORS_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
  };
}

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { JwtVerifier } from "../auth/jwt.js";
import { requireAuth } from "../auth/middleware.js";
import type { DbHandle } from "../db/client.js";
import { interviews, type Interview } from "../db/schema.js";
import { badRequest, serviceUnavailable, unauthorized } from "../lib/errors.js";
import { and, desc, eq } from "drizzle-orm";

export interface InterviewDeps {
  verifier: JwtVerifier;
  dbHandle: DbHandle;
}

const StartBody = z.object({
  title: z.string().min(1).max(200).optional(),
  platform: z.string().min(1).max(64).optional(),
});

const FinishParams = z.object({
  id: z.string().uuid(),
});

function requireDb(dbHandle: DbHandle) {
  if (!dbHandle.enabled || !dbHandle.db) {
    throw serviceUnavailable("database not configured", "db_disabled");
  }
  return dbHandle.db;
}

export async function interviewRoutes(app: FastifyInstance, deps: InterviewDeps) {
  app.get(
    "/api/interviews",
    { preHandler: requireAuth(deps.verifier) },
    async (req) => {
      const db = requireDb(deps.dbHandle);
      const user = req.user;
      if (!user) throw unauthorized();
      const rows: Interview[] = await db
        .select()
        .from(interviews)
        .where(eq(interviews.userId, user.sub))
        .orderBy(desc(interviews.startedAt))
        .limit(50);
      return { interviews: rows };
    },
  );

  app.post(
    "/api/interviews/start",
    { preHandler: requireAuth(deps.verifier) },
    async (req) => {
      const db = requireDb(deps.dbHandle);
      const user = req.user;
      if (!user) throw unauthorized();
      const parsed = StartBody.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw badRequest(parsed.error.issues.map((i) => i.message).join("; "));
      }
      const insertValues: typeof interviews.$inferInsert = {
        userId: user.sub,
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.platform !== undefined
          ? { platform: parsed.data.platform }
          : {}),
      };
      const [inserted] = await db
        .insert(interviews)
        .values(insertValues)
        .returning();
      return { interview: inserted };
    },
  );

  app.post(
    "/api/interviews/:id/finish",
    { preHandler: requireAuth(deps.verifier) },
    async (req) => {
      const db = requireDb(deps.dbHandle);
      const user = req.user;
      if (!user) throw unauthorized();
      const parsed = FinishParams.safeParse(req.params);
      if (!parsed.success) throw badRequest("invalid interview id");

      const [existing] = await db
        .select()
        .from(interviews)
        .where(
          and(
            eq(interviews.id, parsed.data.id),
            eq(interviews.userId, user.sub),
          ),
        )
        .limit(1);
      if (!existing) throw badRequest("interview not found");

      const durationMs = Date.now() - existing.startedAt.getTime();
      const [updated] = await db
        .update(interviews)
        .set({
          status: "finished",
          finishedAt: new Date(),
          durationMs,
        })
        .where(eq(interviews.id, parsed.data.id))
        .returning();
      return { interview: updated };
    },
  );
}

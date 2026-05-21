import type { FastifyInstance } from "fastify";
import type { JwtVerifier } from "../auth/jwt.js";
import type { Env } from "../env.js";
import type { RateLimiter } from "../lib/rate-limit.js";
import type { SttProvider } from "../stt/types.js";
import { WsSession } from "./session.js";

export interface GatewayDeps {
  env: Env;
  verifier: JwtVerifier;
  sttProvider: SttProvider;
  sessionLimiter: RateLimiter;
}

const PROTOCOL_PREFIX = "bearer.";

export async function registerWsGateway(
  app: FastifyInstance,
  deps: GatewayDeps,
): Promise<void> {
  app.get("/ws/audio", { websocket: true }, async (socket, req) => {
    const log = req.log.child({ scope: "ws" });

    const subprotocols = parseSubprotocols(req.headers["sec-websocket-protocol"]);
    const tokenSubproto = subprotocols.find((p) => p.startsWith(PROTOCOL_PREFIX));
    const queryToken = (req.query as { token?: string } | undefined)?.token;
    const token = tokenSubproto?.slice(PROTOCOL_PREFIX.length) ?? queryToken;

    if (!token) {
      socket.send(
        JSON.stringify({
          type: "error",
          code: "missing_token",
          message: "send token via ?token=... or Sec-WebSocket-Protocol: bearer.<jwt>",
        }),
      );
      socket.close(1008, "missing token");
      return;
    }

    let user;
    try {
      user = await deps.verifier.verify(token);
    } catch (err) {
      socket.send(
        JSON.stringify({
          type: "error",
          code: "bad_token",
          message: (err as Error).message,
        }),
      );
      socket.close(1008, "bad token");
      return;
    }

    const limit = deps.sessionLimiter.check(user.sub);
    if (!limit.allowed) {
      socket.send(
        JSON.stringify({
          type: "error",
          code: "session_limit",
          message: `max ${deps.env.WS_SESSION_LIMIT_PER_USER} concurrent sessions per user`,
        }),
      );
      socket.close(1008, "session limit");
      return;
    }

    log.info({ user_id: user.sub }, "ws session opened");

    let session: WsSession;
    try {
      session = new WsSession({
        env: deps.env,
        log,
        ws: socket,
        user,
        sttProvider: deps.sttProvider,
      });
      session.start();
    } catch (err) {
      log.error({ err }, "failed to start session");
      socket.close(1011, "session start failed");
      deps.sessionLimiter.reset(user.sub);
      return;
    }

    socket.on("message", (raw: Buffer, isBinary: boolean) => {
      if (isBinary) {
        session.handleBinary(raw);
      } else {
        session.handleText(raw.toString("utf8"));
      }
    });

    socket.on("close", () => {
      log.info({ user_id: user.sub, session_id: session.id }, "ws session closed");
      session.close();
      deps.sessionLimiter.reset(user.sub);
    });

    socket.on("error", (err) => {
      log.warn({ err }, "ws socket error");
    });
  });
}

function parseSubprotocols(header: string | string[] | undefined): string[] {
  if (!header) return [];
  const raw = Array.isArray(header) ? header.join(",") : header;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

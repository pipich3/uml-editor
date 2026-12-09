import { createServer } from "node:http";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import pg from "pg";
import { CHANNELS, type CommitInfo, type SimulatePrResponse } from "@uml/shared";
import { createBusFromEnv } from "@uml/shared/bus";
import { createAiAgentClient } from "./ai-agent";
import { DiagramService } from "./diagrams";
import { renderEmbedPage } from "./embed";
import { createEngineClient } from "./engine";
import { postJson, UpstreamError } from "./http";
import { mcpHandler } from "./mcp";
import { DIAGRAM_ID_RE, requireEditor } from "./roles";
import { MemoryStore, PgStore, type DiagramStore } from "./store";
import { attachWebSocket } from "./ws";

const SERVICE = "workspace-service";
const PORT = Number(process.env.PORT ?? 3001);
const MODELING_ENGINE_URL = process.env.MODELING_ENGINE_URL ?? "http://localhost:3002";
const AI_AGENT_URL = process.env.AI_AGENT_URL ?? "http://localhost:3003";
const VCS_MOCK_URL = process.env.VCS_MOCK_URL ?? "http://localhost:3004";
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:5173";

type AsyncHandler = (req: Request, res: Response) => Promise<void>;
const handle = (fn: AsyncHandler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

async function main() {
  let store: DiagramStore;
  if (process.env.DATABASE_URL) {
    store = new PgStore(new pg.Pool({ connectionString: process.env.DATABASE_URL }));
  } else {
    console.warn("DATABASE_URL is not set: using in-memory store (data is lost on restart)");
    store = new MemoryStore();
  }
  await store.init();

  const bus = createBusFromEnv(SERVICE);
  const service = new DiagramService(store, createEngineClient(MODELING_ENGINE_URL), bus);
  await bus.subscribe(CHANNELS.AI_DRIFT_DETECTED, (event) => {
    service.broadcast(event.diagramId, { type: "SYSTEM_EVENT", kind: "drift", payload: event });
  });
  const aiAgent = createAiAgentClient(AI_AGENT_URL);

  const app = express();
  app.use(cors({ origin: CORS_ORIGIN, allowedHeaders: ["content-type", "x-user-role"] }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: SERVICE });
  });

  app.param("id", (req, res, next, id: string) => {
    if (!DIAGRAM_ID_RE.test(id)) {
      res.status(400).json({ error: "Diagram id must match [A-Za-z0-9_-]{1,64}" });
      return;
    }
    next();
  });

  app.get(
    "/api/diagrams/:id",
    handle(async (req, res) => {
      res.json(await service.get(req.params.id));
    }),
  );

  app.put(
    "/api/diagrams/:id",
    requireEditor,
    handle(async (req, res) => {
      const { dsl } = req.body ?? {};
      if (typeof dsl !== "string") {
        res.status(400).json({ error: "Body must contain string field `dsl`" });
        return;
      }
      const result = await service.applyDsl(req.params.id, dsl, null);
      if (!result.ok) {
        res.status(422).json({ errors: result.errors });
        return;
      }
      res.json(result.state);
    }),
  );

  app.post(
    "/api/diagrams/:id/lint",
    handle(async (req, res) => {
      const { dsl } = await service.get(req.params.id);
      res.json(await aiAgent.lint(dsl));
    }),
  );

  app.post(
    "/api/diagrams/:id/commit",
    requireEditor,
    handle(async (req, res) => {
      const raw = req.body?.message;
      const message = typeof raw === "string" && raw.trim() ? raw.trim() : "Update diagram";
      res.json(await service.commit(req.params.id, message));
    }),
  );

  app.post(
    "/api/diagrams/:id/simulate-pr",
    requireEditor,
    handle(async (req, res) => {
      const diffText = typeof req.body?.diffText === "string" ? req.body.diffText : undefined;
      const upstream = await postJson("vcs-mock", `${VCS_MOCK_URL}/simulate-pr`, { diagramId: req.params.id, diffText });
      const pr = (await upstream.json()) as SimulatePrResponse;
      service.broadcast(req.params.id, { type: "SYSTEM_EVENT", kind: "pr-opened", payload: pr });
      res.json(pr);
    }),
  );

  app.get(
    "/api/diagrams/:id/commits",
    handle(async (req, res) => {
      let upstream: globalThis.Response;
      try {
        upstream = await fetch(`${VCS_MOCK_URL}/commits/${req.params.id}`, { signal: AbortSignal.timeout(5000) });
      } catch (err) {
        throw new UpstreamError(`vcs-mock unreachable: ${(err as Error).message}`);
      }
      if (!upstream.ok) throw new UpstreamError(`vcs-mock /commits failed: ${upstream.status}`);
      res.json((await upstream.json()) as CommitInfo[]);
    }),
  );

  app.post("/mcp/call", handle(mcpHandler(service)));

  app.get(
    "/embed/:id",
    handle(async (req, res) => {
      res.type("html").send(renderEmbedPage(await service.get(req.params.id)));
    }),
  );

  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const clientError = typeof err.status === "number" && err.status >= 400 && err.status < 500;
    const status = err instanceof UpstreamError ? err.status : clientError ? err.status! : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: err.message });
  });

  const server = createServer(app);
  attachWebSocket(server, service);
  server.listen(PORT, () => {
    console.log(`${SERVICE} listening on :${PORT}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

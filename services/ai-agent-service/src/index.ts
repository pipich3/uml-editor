import express from "express";
import { CHANNELS, type DiagramGraph, type DiagramState, type ParseError } from "@uml/shared";
import { createBusFromEnv } from "@uml/shared/bus";
import { appendToDsl, detectDrift } from "./drift";
import { lint } from "./linter";
import { createAdvisor } from "./llm";

const SERVICE = "ai-agent-service";
const PORT = Number(process.env.PORT ?? 3003);
const MODELING_ENGINE_URL = process.env.MODELING_ENGINE_URL ?? "http://localhost:3002";
const WORKSPACE_URL = process.env.WORKSPACE_URL ?? "http://localhost:3001";

type ParseResult = { ok: true; graph: DiagramGraph } | { ok: false; errors: ParseError[] };

async function postJson(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
}

async function parseDsl(dsl: string): Promise<ParseResult> {
  const res = await postJson(`${MODELING_ENGINE_URL}/parse`, { dsl });
  if (res.status === 422) return { ok: false, errors: ((await res.json()) as { errors: ParseError[] }).errors };
  if (!res.ok) throw new Error(`modeling-engine /parse failed: ${res.status}`);
  return { ok: true, graph: (await res.json()) as DiagramGraph };
}

async function generateDsl(graph: DiagramGraph): Promise<string> {
  const res = await postJson(`${MODELING_ENGINE_URL}/generate`, graph);
  if (!res.ok) throw new Error(`modeling-engine /generate failed: ${res.status}`);
  return ((await res.json()) as { dsl: string }).dsl;
}

async function fetchDiagram(diagramId: string): Promise<DiagramState> {
  const res = await fetch(`${WORKSPACE_URL}/api/diagrams/${diagramId}`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`workspace GET diagram failed: ${res.status}`);
  return (await res.json()) as DiagramState;
}

async function main() {
  const bus = createBusFromEnv(SERVICE);
  const advisor = createAdvisor();

  await bus.subscribe(CHANNELS.VCS_PR_OPENED, async ({ diagramId, prId, diffText }) => {
    const fromCode = await parseDsl(diffText);
    if (!fromCode.ok) {
      console.warn(`[${SERVICE}] ${prId}: diff is not valid DSL, skipping`, fromCode.errors);
      return;
    }
    const diagram = await fetchDiagram(diagramId);
    const added = detectDrift(diagram.graph, fromCode.graph);
    if (added.nodes.length === 0 && added.edges.length === 0) {
      console.log(`[${SERVICE}] ${prId}: no drift for ${diagramId}`);
      return;
    }
    const suggestedDsl = appendToDsl(diagram.dsl, prId, await generateDsl(added));
    await bus.publish(CHANNELS.AI_DRIFT_DETECTED, {
      diagramId,
      prId,
      added,
      removed: { nodes: [], edges: [] },
      suggestedDsl,
    });
    console.log(`[${SERVICE}] ${prId}: drift for ${diagramId}: +${added.nodes.length} nodes, +${added.edges.length} edges`);
  });

  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: SERVICE });
  });

  app.post("/lint", async (req, res) => {
    const { dsl } = req.body ?? {};
    if (typeof dsl !== "string") {
      res.status(400).json({ error: "Body must contain string field `dsl`" });
      return;
    }
    try {
      const parsed = await parseDsl(dsl);
      if (!parsed.ok) {
        res.status(422).json({ errors: parsed.errors });
        return;
      }
      const result = lint(parsed.graph);
      res.json({ ...result, suggestion: await advisor.advise({ findings: result.findings, ruleBasedAdvice: result.suggestion }) });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  app.listen(PORT, () => {
    console.log(`${SERVICE} listening on :${PORT}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import express from "express";
import type { DiagramGraph } from "@uml/shared";
import { generate, isValidId, parse } from "./parser";
import { layout } from "./layout";

const SERVICE = "modeling-engine-service";
const PORT = Number(process.env.PORT ?? 3002);

function isGraph(value: unknown): value is DiagramGraph {
  if (typeof value !== "object" || value === null) return false;
  const { nodes, edges } = value as Record<string, unknown>;
  return (
    Array.isArray(nodes) &&
    Array.isArray(edges) &&
    nodes.every(
      (n) =>
        typeof n?.id === "string" &&
        isValidId(n.id) &&
        typeof n.label === "string" &&
        typeof n.x === "number" &&
        typeof n.y === "number",
    ) &&
    edges.every(
      (e) =>
        typeof e?.id === "string" &&
        typeof e.source === "string" &&
        isValidId(e.source) &&
        typeof e.target === "string" &&
        isValidId(e.target) &&
        (e.label === undefined || typeof e.label === "string"),
    )
  );
}

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: SERVICE });
});

app.post("/parse", (req, res) => {
  const { dsl, prevGraph } = req.body ?? {};
  if (typeof dsl !== "string") {
    res.status(400).json({ error: "Body must contain string field `dsl`" });
    return;
  }
  if (prevGraph !== undefined && !isGraph(prevGraph)) {
    res.status(400).json({ error: "`prevGraph` must be a valid graph" });
    return;
  }
  const result = parse(dsl);
  if (!result.ok) {
    res.status(422).json({ errors: result.errors });
    return;
  }
  res.json(layout(result.graph, prevGraph));
});

app.post("/generate", (req, res) => {
  if (!isGraph(req.body)) {
    res.status(400).json({ error: "Body must be a graph `{ nodes[], edges[] }` with valid ids" });
    return;
  }
  res.json({ dsl: generate(req.body) });
});

app.listen(PORT, () => {
  console.log(`${SERVICE} listening on :${PORT}`);
});

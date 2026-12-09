import { test } from "node:test";
import assert from "node:assert/strict";
import type { DiagramGraph } from "@uml/shared";
import { appendToDsl, detectDrift } from "./drift";

function graph(nodes: string[], edges: [string, string][]): DiagramGraph {
  return {
    nodes: nodes.map((id) => ({ id, label: id, x: 0, y: 0 })),
    edges: edges.map(([source, target]) => ({ id: `${source}->${target}#1`, source, target })),
  };
}

test("reports nodes and edges from code that the diagram lacks", () => {
  const current = graph(["GW", "Auth", "DB"], [["GW", "Auth"], ["Auth", "DB"]]);
  const fromCode = graph(["Payments", "GW", "DB"], [["GW", "Payments"], ["Payments", "DB"], ["Auth", "DB"]]);
  const delta = detectDrift(current, fromCode);
  assert.deepEqual(
    delta.nodes.map((n) => n.id),
    ["Payments"],
  );
  assert.deepEqual(
    delta.edges.map((e) => `${e.source}->${e.target}`),
    ["GW->Payments", "Payments->DB"],
  );
});

test("no drift when code matches the diagram", () => {
  const current = graph(["A", "B"], [["A", "B"]]);
  assert.deepEqual(detectDrift(current, graph(["A", "B"], [["A", "B"]])), { nodes: [], edges: [] });
});

test("appendToDsl adds a commented fragment after the current DSL", () => {
  assert.equal(appendToDsl("node A\n\n", "PR-1", "node B\n\nA -> B\n"), "node A\n\n# Drift from PR-1\nnode B\n\nA -> B\n");
  assert.equal(appendToDsl("", "PR-2", "node B\n"), "# Drift from PR-2\nnode B\n");
});

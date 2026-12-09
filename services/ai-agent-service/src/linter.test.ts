import { test } from "node:test";
import assert from "node:assert/strict";
import type { DiagramGraph } from "@uml/shared";
import { lint } from "./linter";

function graph(nodes: string[], edges: [string, string][]): DiagramGraph {
  return {
    nodes: nodes.map((id) => ({ id, label: id, x: 0, y: 0 })),
    edges: edges.map(([source, target], i) => ({ id: `${source}->${target}#${i}`, source, target })),
  };
}

test("clean graph is valid", () => {
  const result = lint(graph(["A", "B", "C"], [["A", "B"], ["B", "C"]]));
  assert.equal(result.valid, true);
  assert.deepEqual(result.findings, []);
  assert.equal(result.suggestion, "No issues found.");
});

test("detects A → B → A cycle with a recommendation", () => {
  const result = lint(graph(["A", "B"], [["A", "B"], ["B", "A"]]));
  assert.equal(result.valid, false);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].rule, "cyclic-dependency");
  assert.deepEqual(result.findings[0].nodes, ["A", "B"]);
  assert.match(result.findings[0].message, /A → B → A/);
  assert.match(result.suggestion, /Break the cycle A → B → A/);
});

test("detects longer cycles and self-loops separately", () => {
  const result = lint(graph(["A", "B", "C", "D"], [["A", "B"], ["B", "C"], ["C", "A"], ["D", "D"]]));
  const cycles = result.findings.filter((f) => f.rule === "cyclic-dependency");
  assert.deepEqual(
    cycles.map((f) => f.message).sort(),
    ["Cyclic dependency: A → B → C → A", "Cyclic dependency: D → D"],
  );
});

test("detects isolated nodes", () => {
  const result = lint(graph(["A", "B", "Lonely"], [["A", "B"]]));
  assert.deepEqual(
    result.findings.map((f) => [f.rule, f.nodes]),
    [["isolated-node", ["Lonely"]]],
  );
});

test("single node is not reported as isolated", () => {
  assert.equal(lint(graph(["A"], [])).valid, true);
});

test("detects high coupling", () => {
  const result = lint(graph(["Hub", "A", "B", "C", "D"], [["Hub", "A"], ["Hub", "B"], ["C", "Hub"], ["D", "Hub"]]));
  assert.deepEqual(
    result.findings.map((f) => [f.rule, f.nodes]),
    [["high-coupling", ["Hub"]]],
  );
});

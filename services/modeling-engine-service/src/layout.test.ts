import { test } from "node:test";
import assert from "node:assert/strict";
import type { DiagramNode } from "@uml/shared";
import { layout, NODE_HEIGHT, NODE_WIDTH } from "./layout";
import { parse } from "./parser";

function graphOf(dsl: string) {
  const result = parse(dsl);
  assert.ok(result.ok);
  return result.graph;
}

function assertNoOverlap(nodes: DiagramNode[]) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const separate =
        a.x + NODE_WIDTH <= b.x || b.x + NODE_WIDTH <= a.x || a.y + NODE_HEIGHT <= b.y || b.y + NODE_HEIGHT <= a.y;
      assert.ok(separate, `${a.id} overlaps ${b.id}`);
    }
  }
}

test("fresh layout gives every node non-overlapping coordinates", () => {
  const graph = layout(graphOf("A -> B\nA -> C\nB -> D\nC -> D\nnode E"));
  assert.equal(graph.nodes.length, 5);
  assertNoOverlap(graph.nodes);
});

test("existing nodes keep previous coordinates; new nodes do not overlap", () => {
  const first = layout(graphOf("A -> B\nB -> C"));
  const moved = {
    ...first,
    nodes: first.nodes.map((n) => (n.id === "B" ? { ...n, x: 900, y: 500 } : n)),
  };

  const second = layout(graphOf("A -> B\nB -> C\nC -> D\nnode E"), moved);
  const byId = new Map(second.nodes.map((n) => [n.id, n]));
  for (const prev of moved.nodes) {
    assert.deepEqual([byId.get(prev.id)!.x, byId.get(prev.id)!.y], [prev.x, prev.y]);
  }
  assertNoOverlap(second.nodes);
});

test("node order and edges are preserved", () => {
  const input = graphOf("node Z\nZ -> A");
  const output = layout(input);
  assert.deepEqual(
    output.nodes.map((n) => n.id),
    ["Z", "A"],
  );
  assert.deepEqual(output.edges, input.edges);
});

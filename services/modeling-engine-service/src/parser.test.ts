import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, parse } from "./parser";

const SAMPLE = `# Коментар
node GW "API Gateway"
node Auth "IAM Service"
node DB "PostgreSQL"

GW -> Auth : JWT Check
Auth -> DB : SQL Query
Auth -> Cache
`;

function parseOk(dsl: string) {
  const result = parse(dsl);
  assert.ok(result.ok, JSON.stringify(!result.ok && result.errors));
  return result.graph;
}

test("parses nodes, edges, comments and implicit nodes", () => {
  const graph = parseOk(SAMPLE);
  assert.deepEqual(
    graph.nodes.map((n) => [n.id, n.label]),
    [
      ["GW", "API Gateway"],
      ["Auth", "IAM Service"],
      ["DB", "PostgreSQL"],
      ["Cache", "Cache"],
    ],
  );
  assert.deepEqual(graph.edges, [
    { id: "GW->Auth#1", source: "GW", target: "Auth", label: "JWT Check" },
    { id: "Auth->DB#1", source: "Auth", target: "DB", label: "SQL Query" },
    { id: "Auth->Cache#1", source: "Auth", target: "Cache" },
  ]);
});

test("node without label uses id; escaped quotes in label", () => {
  const graph = parseOk('node A\nnode B "Say \\"hi\\" \\\\ bye"');
  assert.equal(graph.nodes[0].label, "A");
  assert.equal(graph.nodes[1].label, 'Say "hi" \\ bye');
});

test("edge before declaration keeps first-appearance order and gets label", () => {
  const graph = parseOk('A -> B\nnode B "Bee"');
  assert.deepEqual(
    graph.nodes.map((n) => [n.id, n.label]),
    [
      ["A", "A"],
      ["B", "Bee"],
    ],
  );
});

test("parallel edges get sequential ids", () => {
  const graph = parseOk("A -> B : one\nA -> B : two\nB -> A");
  assert.deepEqual(
    graph.edges.map((e) => e.id),
    ["A->B#1", "A->B#2", "B->A#1"],
  );
});

test("edge with empty label after colon has no label", () => {
  const graph = parseOk("A -> B :");
  assert.equal(graph.edges[0].label, undefined);
});

test("reports syntax errors with line numbers", () => {
  const result = parse('node A\n\nA => B\nnode 1bad\nnode A "again"');
  assert.ok(!result.ok);
  assert.deepEqual(
    result.errors.map((e) => e.line),
    [3, 4, 5],
  );
  assert.match(result.errors[2].message, /already declared/);
});

test("empty input gives empty graph and empty DSL", () => {
  const graph = parseOk("\n  \n# only comment\n");
  assert.deepEqual(graph, { nodes: [], edges: [] });
  assert.equal(generate(graph), "");
});

test("generate emits nodes, blank line, edges, without coordinates", () => {
  const dsl = generate(parseOk(SAMPLE));
  assert.equal(
    dsl,
    `node GW "API Gateway"
node Auth "IAM Service"
node DB "PostgreSQL"
node Cache

GW -> Auth : JWT Check
Auth -> DB : SQL Query
Auth -> Cache
`,
  );
});

test("generate escapes quotes and flattens multi-line labels", () => {
  const dsl = generate({
    nodes: [{ id: "A", label: 'He said "x"\nnext', x: 1, y: 2 }],
    edges: [{ id: "A->A#1", source: "A", target: "A", label: "line1\nline2" }],
  });
  assert.equal(dsl, 'node A "He said \\"x\\" next"\n\nA -> A : line1 line2\n');
});

test("round-trip: parse(generate(parse(dsl))) equals parse(dsl)", () => {
  for (const dsl of [SAMPLE, 'node B "Say \\"hi\\""\nA -> B : x\nA -> B : y', "A -> B"]) {
    const first = parseOk(dsl);
    assert.deepEqual(parseOk(generate(first)), first);
  }
});

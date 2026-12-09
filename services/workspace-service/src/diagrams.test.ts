import { test } from "node:test";
import assert from "node:assert/strict";
import type { DiagramGraph, ServerMessage } from "@uml/shared";
import { createNoopBus } from "@uml/shared/bus";
import { DiagramService } from "./diagrams";
import type { EngineClient } from "./engine";
import { MemoryStore } from "./store";

function fakeEngine(calls: string[]): EngineClient {
  return {
    async parse(dsl, prevGraph) {
      calls.push("parse");
      if (dsl.includes("=>")) return { ok: false, errors: [{ line: 1, message: "bad" }] };
      const prev = new Map((prevGraph?.nodes ?? []).map((n) => [n.id, n]));
      const code = dsl.split("\n").filter((l) => !l.startsWith("#")).join("\n");
      const ids = [...new Set(code.match(/[A-Za-z_]\w*/g)?.filter((t) => t !== "node") ?? [])];
      return {
        ok: true,
        graph: {
          nodes: ids.map((id, i) => ({ id, label: id, x: prev.get(id)?.x ?? i * 100, y: prev.get(id)?.y ?? 0 })),
          edges: [],
        },
      };
    },
    async generate(graph) {
      calls.push("generate");
      return graph.nodes.map((n) => `node ${n.id}`).join("\n");
    },
  };
}

function setup() {
  const calls: string[] = [];
  const store = new MemoryStore();
  const published: unknown[] = [];
  const bus = { ...createNoopBus("test"), publish: async (channel: string, payload: unknown) => void published.push({ channel, payload }) };
  const service = new DiagramService(store, fakeEngine(calls), bus);
  const received: ServerMessage[] = [];
  service.subscribe("d", (m) => received.push(m));
  return { service, calls, received, store, published };
}

test("applyDsl saves state, bumps version and broadcasts STATE with origin", async () => {
  const { service, received } = setup();
  const result = await service.applyDsl("d", "node A", "c1");
  assert.ok(result.ok);
  assert.equal(result.state.version, 1);
  assert.equal(received.length, 1);
  assert.equal(received[0].type, "STATE");
  assert.equal(received[0].type === "STATE" && received[0].originClientId, "c1");
  assert.equal((await service.get("d")).dsl, "node A");
});

test("invalid DSL returns errors and keeps stored state", async () => {
  const { service, received } = setup();
  await service.applyDsl("d", "node A", "c1");
  const result = await service.applyDsl("d", "A => B", "c1");
  assert.ok(!result.ok);
  assert.equal((await service.get("d")).version, 1);
  assert.equal(received.length, 1);
});

test("drag-only graph update keeps DSL text and skips the engine", async () => {
  const { service, calls } = setup();
  await service.applyDsl("d", "# comment\nnode A", "c1");
  const current = await service.get("d");
  const dragged: DiagramGraph = { ...current.graph, nodes: [{ ...current.graph.nodes[0], x: 777, y: 888 }] };
  calls.length = 0;

  const result = await service.applyGraph("d", dragged, "c2");
  assert.ok(result.ok);
  assert.deepEqual(calls, []);
  assert.equal(result.state.dsl, "# comment\nnode A");
  assert.deepEqual([result.state.graph.nodes[0].x, result.state.graph.nodes[0].y], [777, 888]);
});

test("structural graph update regenerates DSL", async () => {
  const { service, calls } = setup();
  await service.applyDsl("d", "node A", "c1");
  const current = await service.get("d");
  calls.length = 0;

  const result = await service.applyGraph(
    "d",
    { nodes: [...current.graph.nodes, { id: "B", label: "B", x: 5, y: 6 }], edges: [] },
    "c2",
  );
  assert.ok(result.ok);
  assert.deepEqual(calls, ["generate", "parse"]);
  assert.equal(result.state.dsl, "node A\nnode B");
  assert.deepEqual([result.state.graph.nodes[1].x, result.state.graph.nodes[1].y], [5, 6]);
});

test("concurrent updates are serialized and versions are unique", async () => {
  const { service } = setup();
  const results = await Promise.all(["node A", "node B", "node C"].map((dsl) => service.applyDsl("d", dsl, "c")));
  const versions = results.map((r) => (r.ok ? r.state.version : -1)).sort();
  assert.deepEqual(versions, [1, 2, 3]);
  assert.equal((await service.get("d")).version, 3);
});

test("commit stores a commit, publishes diagram.saved and notifies the room", async () => {
  const { service, store, published, received } = setup();
  await service.applyDsl("d", "node A", "c1");
  const result = await service.commit("d", "first");
  assert.match(result.sha, /^[0-9a-f]{40}$/);
  assert.deepEqual(store.commits, [{ diagramId: "d", sha: result.sha, dsl: "node A", message: "first" }]);
  assert.deepEqual(published, [
    { channel: "diagram.saved", payload: { diagramId: "d", sha: result.sha, dsl: "node A", message: "first" } },
  ]);
  const last = received.at(-1);
  assert.ok(last?.type === "SYSTEM_EVENT" && last.kind === "committed");
});

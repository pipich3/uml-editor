import { test } from "node:test";
import assert from "node:assert/strict";
import { newDb } from "pg-mem";
import { MemoryStore, PgStore, type DiagramStore } from "./store";

function pgStore(): DiagramStore {
  const { Pool } = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  return new PgStore(new Pool());
}

for (const [name, make] of [
  ["PgStore", pgStore],
  ["MemoryStore", () => new MemoryStore()],
] as const) {
  test(`${name}: creates empty diagram, saves and reads it back`, async () => {
    const store = make();
    await store.init();
    await store.init();

    const created = await store.getOrCreate("demo");
    assert.deepEqual(created, { id: "demo", dsl: "", graph: { nodes: [], edges: [] }, version: 0 });

    const state = {
      id: "demo",
      dsl: "A -> B",
      graph: {
        nodes: [
          { id: "A", label: "A", x: 1, y: 2 },
          { id: "B", label: "B", x: 3, y: 4 },
        ],
        edges: [{ id: "A->B#1", source: "A", target: "B" }],
      },
      version: 1,
    };
    await store.save(state);
    assert.deepEqual(await store.getOrCreate("demo"), state);
    assert.equal((await store.getOrCreate("other")).version, 0);
  });
}

test("PgStore: addCommit inserts into commits", async () => {
  const { Pool } = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  const pool = new Pool();
  const store = new PgStore(pool);
  await store.init();
  await store.addCommit({ diagramId: "demo", sha: "abc", dsl: "node A", message: "first" });
  const { rows } = await pool.query("SELECT diagram_id, sha, dsl, message FROM commits");
  assert.deepEqual(rows, [{ diagram_id: "demo", sha: "abc", dsl: "node A", message: "first" }]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import RedisMock from "ioredis-mock";
import type { Redis } from "ioredis";
import { createRedisBus } from "./bus";
import { CHANNELS, type DiagramSavedEvent } from "./index";

const factory = () => new RedisMock() as unknown as Redis;

test("publish reaches every subscriber of the channel, other channels are not delivered", async () => {
  const producer = createRedisBus("redis://mock", factory);
  const consumerA = createRedisBus("redis://mock", factory);
  const consumerB = createRedisBus("redis://mock", factory);

  const gotA: DiagramSavedEvent[] = [];
  const gotB: DiagramSavedEvent[] = [];
  const other: unknown[] = [];
  const delivered = new Promise<void>((resolve) => {
    const check = () => gotA.length === 1 && gotB.length === 1 && resolve();
    void consumerA.subscribe(CHANNELS.DIAGRAM_SAVED, (p) => void (gotA.push(p), check()));
    void consumerB.subscribe(CHANNELS.DIAGRAM_SAVED, (p) => void (gotB.push(p), check()));
  });
  await consumerA.subscribe(CHANNELS.VCS_PR_OPENED, (p) => void other.push(p));
  await new Promise((r) => setTimeout(r, 20));

  const event = { diagramId: "d", sha: "abc", dsl: "node A", message: "m" };
  await producer.publish(CHANNELS.DIAGRAM_SAVED, event);
  await delivered;

  assert.deepEqual(gotA, [event]);
  assert.deepEqual(gotB, [event]);
  assert.deepEqual(other, []);
  for (const bus of [producer, consumerA, consumerB]) await bus.close();
});

test("a failing handler does not stop other handlers", async () => {
  const bus = createRedisBus("redis://mock", factory);
  const received = new Promise<string>((resolve) => {
    void bus.subscribe(CHANNELS.AI_DRIFT_DETECTED, () => {
      throw new Error("boom");
    });
    void bus.subscribe(CHANNELS.AI_DRIFT_DETECTED, (p) => resolve(p.prId));
  });
  await new Promise((r) => setTimeout(r, 20));
  const originalError = console.error;
  console.error = () => {};
  try {
    await bus.publish(CHANNELS.AI_DRIFT_DETECTED, {
      diagramId: "d",
      prId: "PR-1",
      added: { nodes: [], edges: [] },
      removed: { nodes: [], edges: [] },
      suggestedDsl: "",
    });
    assert.equal(await received, "PR-1");
  } finally {
    console.error = originalError;
    await bus.close();
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MockRepo } from "./repo";

test("commit writes <id>.dsl and appends to the commit log, newest first", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "vcs-mock-"));
  try {
    const repo = new MockRepo(path.join(dir, "repo"));
    assert.deepEqual(await repo.commits("demo"), []);

    await repo.commit({ diagramId: "demo", sha: "a".repeat(40), dsl: "node A\n", message: "first" });
    await repo.commit({ diagramId: "other", sha: "b".repeat(40), dsl: "node B\n", message: "other" });
    await repo.commit({ diagramId: "demo", sha: "c".repeat(40), dsl: "node A\nnode C\n", message: "second" });

    assert.equal(await readFile(path.join(dir, "repo", "demo.dsl"), "utf8"), "node A\nnode C\n");
    const commits = await repo.commits("demo");
    assert.deepEqual(
      commits.map((c) => [c.message, c.file]),
      [
        ["second", "demo.dsl"],
        ["first", "demo.dsl"],
      ],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rejects diagram ids that could escape the repo directory", async () => {
  const repo = new MockRepo(tmpdir());
  await assert.rejects(repo.commit({ diagramId: "../evil", sha: "x", dsl: "", message: "" }), /Invalid diagram id/);
});

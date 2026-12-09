import { test } from "node:test";
import assert from "node:assert/strict";
import { addedLinesForFile, diagramIdFromLabels, translatePullRequestWebhook } from "./github";
import { MOCK_REPOSITORY, MockGitHosting } from "./mock-hosting";
import { DEFAULT_PR_DIFF } from "./repo";

test("addedLinesForFile keeps only added lines of the given file", () => {
  const diff = [
    "diff --git a/src/app.ts b/src/app.ts",
    "--- a/src/app.ts",
    "+++ b/src/app.ts",
    "+const x = 1;",
    "diff --git a/demo.dsl b/demo.dsl",
    "--- a/demo.dsl",
    "+++ b/demo.dsl",
    "@@ -1,2 +1,3 @@",
    " node A",
    "-A -> B",
    "+A -> C",
    "+node C",
  ].join("\n");
  assert.equal(addedLinesForFile(diff, "demo.dsl"), "A -> C\nnode C\n");
  assert.equal(addedLinesForFile(diff, "other.dsl"), "");
});

test("diagramIdFromLabels reads a valid diagram:<id> label", () => {
  assert.equal(diagramIdFromLabels([{ name: "bug" }, { name: "diagram:demo" }]), "demo");
  assert.equal(diagramIdFromLabels([{ name: "diagram:../etc" }]), null);
  assert.equal(diagramIdFromLabels(undefined), null);
});

test("a GitHub pull_request webhook translates into the domain PrOpenedEvent", async () => {
  const hosting = new MockGitHosting();
  const payload = hosting.openPullRequest("demo", DEFAULT_PR_DIFF);
  assert.deepEqual(await translatePullRequestWebhook("pull_request", payload, hosting), {
    diagramId: "demo",
    prId: "PR-1",
    diffText: DEFAULT_PR_DIFF,
  });
});

test("irrelevant webhooks are ignored and malformed or unknown ones rejected", async () => {
  const hosting = new MockGitHosting();
  const payload = hosting.openPullRequest("demo", DEFAULT_PR_DIFF);
  assert.equal(await translatePullRequestWebhook("push", payload, hosting), null);
  assert.equal(await translatePullRequestWebhook("pull_request", { ...payload, action: "closed" }, hosting), null);
  const unlabeled = { ...payload, pull_request: { ...payload.pull_request, labels: [] } };
  assert.equal(await translatePullRequestWebhook("pull_request", unlabeled, hosting), null);
  await assert.rejects(translatePullRequestWebhook("pull_request", { action: "opened" }, hosting), { status: 400 });
  await assert.rejects(translatePullRequestWebhook("pull_request", { ...payload, number: 99 }, hosting), { status: 404 });
  await assert.rejects(hosting.pullRequestDiff("other/repo", 1), { status: 404 });
  assert.equal(payload.repository.full_name, MOCK_REPOSITORY);
});

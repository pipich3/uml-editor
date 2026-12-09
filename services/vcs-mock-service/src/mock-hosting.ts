import { WebhookError, type GitHostingApi, type GitHubPullRequestWebhook } from "./github";

export const MOCK_REPOSITORY = "demo-org/architecture";

export class MockGitHosting implements GitHostingApi {
  private readonly diffs = new Map<number, string>();
  private counter = 0;

  openPullRequest(diagramId: string, dslFragment: string): GitHubPullRequestWebhook {
    const number = ++this.counter;
    const file = `${diagramId}.dsl`;
    const lines = dslFragment.split("\n").filter((l) => l.trim() !== "");
    this.diffs.set(
      number,
      [
        "diff --git a/src/app.ts b/src/app.ts",
        "--- a/src/app.ts",
        "+++ b/src/app.ts",
        "@@ -1,1 +1,2 @@",
        " export const app = createApp();",
        "+app.use(paymentsRouter);",
        `diff --git a/${file} b/${file}`,
        `--- a/${file}`,
        `+++ b/${file}`,
        `@@ -1,0 +1,${lines.length} @@`,
        ...lines.map((l) => `+${l}`),
        "",
      ].join("\n"),
    );
    return {
      action: "opened",
      number,
      pull_request: { title: `Update ${diagramId}`, head: { ref: `feature/pr-${number}` }, labels: [{ name: `diagram:${diagramId}` }] },
      repository: { full_name: MOCK_REPOSITORY },
    };
  }

  async pullRequestDiff(repository: string, prNumber: number): Promise<string> {
    const diff = repository === MOCK_REPOSITORY ? this.diffs.get(prNumber) : undefined;
    if (diff === undefined) throw new WebhookError(`Pull request ${repository}#${prNumber} not found`, 404);
    return diff;
  }
}

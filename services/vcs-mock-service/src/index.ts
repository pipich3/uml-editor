import path from "node:path";
import express from "express";
import { CHANNELS, type PrOpenedEvent } from "@uml/shared";
import { createBusFromEnv } from "@uml/shared/bus";
import { translatePullRequestWebhook, WebhookError } from "./github";
import { MockGitHosting } from "./mock-hosting";
import { DEFAULT_PR_DIFF, DIAGRAM_ID_RE, MockRepo } from "./repo";

const SERVICE = "vcs-mock-service";
const PORT = Number(process.env.PORT ?? 3004);
const repo = new MockRepo(process.env.MOCK_REPO_DIR ?? path.resolve("mock-git-repo"));

async function main() {
  const bus = createBusFromEnv(SERVICE);
  await bus.subscribe(CHANNELS.DIAGRAM_SAVED, async (event) => {
    const info = await repo.commit(event);
    console.log(`[${SERVICE}] committed ${info.file} as ${info.sha.slice(0, 7)} "${info.message}"`);
  });

  const hosting = new MockGitHosting();
  async function publishPrOpened(event: PrOpenedEvent) {
    await bus.publish(CHANNELS.VCS_PR_OPENED, event);
    console.log(`[${SERVICE}] opened ${event.prId} for ${event.diagramId}`);
  }

  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: SERVICE });
  });

  app.get("/commits/:diagramId", async (req, res) => {
    if (!DIAGRAM_ID_RE.test(req.params.diagramId)) {
      res.status(400).json({ error: "Invalid diagram id" });
      return;
    }
    res.json(await repo.commits(req.params.diagramId));
  });

  app.post("/simulate-pr", async (req, res) => {
    const { diagramId, diffText } = req.body ?? {};
    if (typeof diagramId !== "string" || !DIAGRAM_ID_RE.test(diagramId)) {
      res.status(400).json({ error: "`diagramId` must match [A-Za-z0-9_-]{1,64}" });
      return;
    }
    if (diffText !== undefined && typeof diffText !== "string") {
      res.status(400).json({ error: "`diffText` must be a string" });
      return;
    }
    const payload = hosting.openPullRequest(diagramId, diffText || DEFAULT_PR_DIFF);
    const event = await translatePullRequestWebhook("pull_request", payload, hosting);
    if (!event) {
      res.status(422).json({ error: "Pull request has no diagram changes" });
      return;
    }
    await publishPrOpened(event);
    res.json({ prId: event.prId });
  });

  app.post("/webhooks/github", async (req, res) => {
    try {
      const event = await translatePullRequestWebhook(req.header("x-github-event"), req.body, hosting);
      if (!event) {
        res.status(202).json({ ignored: true });
        return;
      }
      await publishPrOpened(event);
      res.status(202).json({ prId: event.prId });
    } catch (err) {
      res.status(err instanceof WebhookError ? err.status : 500).json({ error: (err as Error).message });
    }
  });

  app.listen(PORT, () => {
    console.log(`${SERVICE} listening on :${PORT} (repo: ${repo.dir})`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

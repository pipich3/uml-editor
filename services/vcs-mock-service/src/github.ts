import type { PrOpenedEvent } from "@uml/shared";
import { DIAGRAM_ID_RE } from "./repo";

export interface GitHubPullRequestWebhook {
  action: string;
  number: number;
  pull_request: { title: string; head: { ref: string }; labels?: { name: string }[] };
  repository: { full_name: string };
}

export interface GitHostingApi {
  pullRequestDiff(repository: string, prNumber: number): Promise<string>;
}

export class WebhookError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const HANDLED_ACTIONS = new Set(["opened", "reopened", "synchronize"]);
const DIAGRAM_LABEL = "diagram:";

export function isPullRequestWebhook(payload: unknown): payload is GitHubPullRequestWebhook {
  const p = payload as GitHubPullRequestWebhook | null;
  return (
    typeof p?.action === "string" &&
    Number.isInteger(p.number) &&
    typeof p.pull_request?.title === "string" &&
    typeof p.repository?.full_name === "string"
  );
}

export function diagramIdFromLabels(labels: { name: string }[] = []): string | null {
  const id = labels.find((l) => l.name.startsWith(DIAGRAM_LABEL))?.name.slice(DIAGRAM_LABEL.length);
  return id && DIAGRAM_ID_RE.test(id) ? id : null;
}

export function addedLinesForFile(unifiedDiff: string, file: string): string {
  const added: string[] = [];
  let inFile = false;
  for (const line of unifiedDiff.split("\n")) {
    if (line.startsWith("diff --git ")) inFile = false;
    else if (line.startsWith("+++ ")) inFile = line.slice(4).trim() === `b/${file}`;
    else if (inFile && line.startsWith("+")) added.push(line.slice(1));
  }
  return added.length > 0 ? `${added.join("\n")}\n` : "";
}

export async function translatePullRequestWebhook(
  eventName: string | undefined,
  payload: unknown,
  api: GitHostingApi,
): Promise<PrOpenedEvent | null> {
  if (eventName !== "pull_request") return null;
  if (!isPullRequestWebhook(payload)) throw new WebhookError("Malformed pull_request payload");
  if (!HANDLED_ACTIONS.has(payload.action)) return null;
  const diagramId = diagramIdFromLabels(payload.pull_request.labels);
  if (!diagramId) return null;
  const diff = await api.pullRequestDiff(payload.repository.full_name, payload.number);
  const diffText = addedLinesForFile(diff, `${diagramId}.dsl`);
  if (!diffText) return null;
  return { diagramId, prId: `PR-${payload.number}`, diffText };
}

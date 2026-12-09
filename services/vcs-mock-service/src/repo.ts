import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CommitInfo, DiagramSavedEvent } from "@uml/shared";

export const DIAGRAM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const LOG_FILE = "commits.log";

export class MockRepo {
  constructor(readonly dir: string) {}

  async commit(event: DiagramSavedEvent): Promise<CommitInfo> {
    if (!DIAGRAM_ID_RE.test(event.diagramId)) throw new Error(`Invalid diagram id: ${event.diagramId}`);
    await mkdir(this.dir, { recursive: true });
    const file = `${event.diagramId}.dsl`;
    await writeFile(path.join(this.dir, file), event.dsl);
    const info: CommitInfo = {
      diagramId: event.diagramId,
      sha: event.sha,
      message: event.message,
      file,
      at: new Date().toISOString(),
    };
    await appendFile(path.join(this.dir, LOG_FILE), `${JSON.stringify(info)}\n`);
    return info;
  }

  async commits(diagramId: string): Promise<CommitInfo[]> {
    let raw: string;
    try {
      raw = await readFile(path.join(this.dir, LOG_FILE), "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
    return raw
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as CommitInfo)
      .filter((c) => c.diagramId === diagramId)
      .reverse();
  }
}

export const DEFAULT_PR_DIFF = `node Payments "Payment Service"
GW -> Payments : REST
Payments -> DB : SQL Query
`;

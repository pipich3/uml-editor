import type { DiagramGraph, DiagramState } from "@uml/shared";

export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export interface DiagramStore {
  init(): Promise<void>;
  getOrCreate(id: string): Promise<DiagramState>;
  save(state: DiagramState): Promise<void>;
  addCommit(commit: StoredCommit): Promise<void>;
}

export interface StoredCommit {
  diagramId: string;
  sha: string;
  dsl: string;
  message: string;
}

const EMPTY_GRAPH: DiagramGraph = { nodes: [], edges: [] };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS diagrams (
  id TEXT PRIMARY KEY,
  dsl TEXT NOT NULL,
  graph_json JSONB NOT NULL,
  version INTEGER NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS commits (
  id SERIAL PRIMARY KEY,
  diagram_id TEXT NOT NULL,
  sha TEXT NOT NULL,
  dsl TEXT NOT NULL,
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export class PgStore implements DiagramStore {
  constructor(private readonly db: Queryable) {}

  async init(): Promise<void> {
    await this.db.query(SCHEMA);
  }

  async getOrCreate(id: string): Promise<DiagramState> {
    await this.db.query(
      "INSERT INTO diagrams (id, dsl, graph_json, version) VALUES ($1, '', $2, 0) ON CONFLICT (id) DO NOTHING",
      [id, JSON.stringify(EMPTY_GRAPH)],
    );
    const { rows } = await this.db.query("SELECT id, dsl, graph_json, version FROM diagrams WHERE id = $1", [id]);
    const row = rows[0];
    const graph = typeof row.graph_json === "string" ? JSON.parse(row.graph_json) : row.graph_json;
    return { id: row.id, dsl: row.dsl, graph, version: Number(row.version) };
  }

  async save(state: DiagramState): Promise<void> {
    await this.db.query(
      "UPDATE diagrams SET dsl = $2, graph_json = $3, version = $4, updated_at = now() WHERE id = $1",
      [state.id, state.dsl, JSON.stringify(state.graph), state.version],
    );
  }

  async addCommit(commit: StoredCommit): Promise<void> {
    await this.db.query("INSERT INTO commits (diagram_id, sha, dsl, message) VALUES ($1, $2, $3, $4)", [
      commit.diagramId,
      commit.sha,
      commit.dsl,
      commit.message,
    ]);
  }
}

export class MemoryStore implements DiagramStore {
  private readonly diagrams = new Map<string, DiagramState>();
  readonly commits: StoredCommit[] = [];

  async init(): Promise<void> {}

  async getOrCreate(id: string): Promise<DiagramState> {
    if (!this.diagrams.has(id)) this.diagrams.set(id, { id, dsl: "", graph: EMPTY_GRAPH, version: 0 });
    return structuredClone(this.diagrams.get(id)!);
  }

  async save(state: DiagramState): Promise<void> {
    this.diagrams.set(state.id, structuredClone(state));
  }

  async addCommit(commit: StoredCommit): Promise<void> {
    this.commits.push({ ...commit });
  }
}

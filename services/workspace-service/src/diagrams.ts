import { createHash } from "node:crypto";
import { CHANNELS, type DiagramGraph, type DiagramState, type ParseError, type ServerMessage } from "@uml/shared";
import type { EventBus } from "@uml/shared/bus";
import type { EngineClient } from "./engine";
import type { DiagramStore } from "./store";

export type ApplyResult = { ok: true; state: DiagramState } | { ok: false; errors: ParseError[] };
type Listener = (message: ServerMessage) => void;

function structureKey(graph: DiagramGraph): string {
  return JSON.stringify([
    graph.nodes.map((n) => [n.id, n.label]),
    graph.edges.map((e) => [e.source, e.target, e.label ?? ""]),
  ]);
}

export class DiagramService {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly rooms = new Map<string, Set<Listener>>();

  constructor(
    private readonly store: DiagramStore,
    private readonly engine: EngineClient,
    private readonly bus: EventBus,
  ) {}

  commit(id: string, message: string): Promise<{ sha: string; message: string; version: number }> {
    return this.serialize(id, async () => {
      const state = await this.store.getOrCreate(id);
      const sha = createHash("sha1").update(`${id}:${state.version}:${state.dsl}:${Date.now()}`).digest("hex");
      await this.store.addCommit({ diagramId: id, sha, dsl: state.dsl, message });
      await this.bus.publish(CHANNELS.DIAGRAM_SAVED, { diagramId: id, sha, dsl: state.dsl, message });
      this.broadcast(id, { type: "SYSTEM_EVENT", kind: "committed", payload: { sha, message } });
      return { sha, message, version: state.version };
    });
  }

  get(id: string): Promise<DiagramState> {
    return this.store.getOrCreate(id);
  }

  subscribe(id: string, listener: Listener): () => void {
    const room = this.rooms.get(id) ?? new Set<Listener>();
    room.add(listener);
    this.rooms.set(id, room);
    return () => {
      room.delete(listener);
      if (room.size === 0) this.rooms.delete(id);
    };
  }

  broadcast(id: string, message: ServerMessage): void {
    for (const listener of this.rooms.get(id) ?? []) listener(message);
  }

  applyDsl(id: string, dsl: string, originClientId: string | null): Promise<ApplyResult> {
    return this.serialize(id, async () => {
      const current = await this.store.getOrCreate(id);
      const parsed = await this.engine.parse(dsl, current.graph);
      if (!parsed.ok) return parsed;
      return this.persist(current, dsl, parsed.graph, originClientId);
    });
  }

  applyGraph(id: string, graph: DiagramGraph, originClientId: string | null): Promise<ApplyResult> {
    return this.serialize(id, async () => {
      const current = await this.store.getOrCreate(id);

      if (structureKey(graph) === structureKey(current.graph)) {
        const positions = new Map(graph.nodes.map((n) => [n.id, n]));
        const moved = {
          nodes: current.graph.nodes.map((n) => {
            const p = positions.get(n.id);
            return p ? { ...n, x: p.x, y: p.y } : n;
          }),
          edges: current.graph.edges,
        };
        return this.persist(current, current.dsl, moved, originClientId);
      }

      const dsl = await this.engine.generate(graph);
      const parsed = await this.engine.parse(dsl, graph);
      if (!parsed.ok) return parsed;
      return this.persist(current, dsl, parsed.graph, originClientId);
    });
  }

  private async persist(
    current: DiagramState,
    dsl: string,
    graph: DiagramGraph,
    originClientId: string | null,
  ): Promise<ApplyResult> {
    const state: DiagramState = { id: current.id, dsl, graph, version: current.version + 1 };
    await this.store.save(state);
    this.broadcast(state.id, { type: "STATE", ...state, originClientId });
    return { ok: true, state };
  }

  private serialize<T>(id: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(id) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.queues.set(
      id,
      next.catch(() => undefined),
    );
    return next;
  }
}

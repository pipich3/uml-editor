import type { DiagramGraph, ParseError } from "@uml/shared";
import { postJson } from "./http";

export type EngineParseResult = { ok: true; graph: DiagramGraph } | { ok: false; errors: ParseError[] };

export interface EngineClient {
  parse(dsl: string, prevGraph?: DiagramGraph): Promise<EngineParseResult>;
  generate(graph: DiagramGraph): Promise<string>;
}

export function createEngineClient(baseUrl: string): EngineClient {
  return {
    async parse(dsl, prevGraph) {
      const res = await postJson("modeling-engine", `${baseUrl}/parse`, { dsl, prevGraph });
      if (res.status === 422) return { ok: false, errors: ((await res.json()) as { errors: ParseError[] }).errors };
      return { ok: true, graph: (await res.json()) as DiagramGraph };
    },
    async generate(graph) {
      const res = await postJson("modeling-engine", `${baseUrl}/generate`, graph);
      return ((await res.json()) as { dsl: string }).dsl;
    },
  };
}

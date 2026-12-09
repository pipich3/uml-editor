import type { DiagramGraph, GraphDelta } from "@uml/shared";

export function detectDrift(current: DiagramGraph, fromCode: DiagramGraph): GraphDelta {
  const knownNodes = new Set(current.nodes.map((n) => n.id));
  const knownPairs = new Set(current.edges.map((e) => `${e.source}->${e.target}`));
  return {
    nodes: fromCode.nodes.filter((n) => !knownNodes.has(n.id)),
    edges: fromCode.edges.filter((e) => !knownPairs.has(`${e.source}->${e.target}`)),
  };
}

export function appendToDsl(currentDsl: string, prId: string, generatedFragment: string): string {
  const base = currentDsl.trimEnd();
  const fragment = `# Drift from ${prId}\n${generatedFragment.trimEnd()}\n`;
  return base ? `${base}\n\n${fragment}` : fragment;
}

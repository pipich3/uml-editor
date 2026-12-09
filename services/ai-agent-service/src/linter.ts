import type { DiagramGraph, LintFinding, LintResponse } from "@uml/shared";

export const COUPLING_THRESHOLD = 4;

function adjacency(graph: DiagramGraph): Map<string, string[]> {
  const adj = new Map(graph.nodes.map((n) => [n.id, [] as string[]]));
  for (const e of graph.edges) adj.get(e.source)?.push(e.target);
  return adj;
}

function stronglyConnected(graph: DiagramGraph, adj: Map<string, string[]>): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const result: string[][] = [];

  const visit = (v: string) => {
    indices.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, indices.get(w)!));
      }
    }
    if (low.get(v) === indices.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      result.push(component);
    }
  };

  for (const n of graph.nodes) if (!indices.has(n.id)) visit(n.id);
  return result;
}

function cyclePath(start: string, members: Set<string>, adj: Map<string, string[]>): string[] {
  const path: string[] = [];
  const seen = new Set<string>();
  const walk = (v: string): boolean => {
    path.push(v);
    seen.add(v);
    for (const w of adj.get(v) ?? []) {
      if (w === start) return true;
      if (members.has(w) && !seen.has(w) && walk(w)) return true;
    }
    path.pop();
    return false;
  };
  walk(start);
  return [...path, start];
}

export function lint(graph: DiagramGraph): LintResponse {
  const adj = adjacency(graph);
  const order = new Map(graph.nodes.map((n, i) => [n.id, i]));
  const findings: LintFinding[] = [];
  const suggestions: string[] = [];

  for (const component of stronglyConnected(graph, adj)) {
    const selfLoop = component.length === 1 && (adj.get(component[0]) ?? []).includes(component[0]);
    if (component.length < 2 && !selfLoop) continue;
    const members = new Set(component);
    const start = [...component].sort((a, b) => order.get(a)! - order.get(b)!)[0];
    const path = cyclePath(start, members, adj);
    findings.push({
      rule: "cyclic-dependency",
      severity: "warning",
      nodes: [...members].sort((a, b) => order.get(a)! - order.get(b)!),
      message: `Cyclic dependency: ${path.join(" → ")}`,
    });
    suggestions.push(
      `Break the cycle ${path.join(" → ")}: invert one dependency or replace the call ${path[path.length - 2]} → ${start} with an async event.`,
    );
  }

  const connected = new Set(graph.edges.flatMap((e) => [e.source, e.target]));
  const isolated = graph.nodes.length > 1 ? graph.nodes.filter((n) => !connected.has(n.id)).map((n) => n.id) : [];
  if (isolated.length > 0) {
    findings.push({
      rule: "isolated-node",
      severity: "info",
      nodes: isolated,
      message: `Isolated node${isolated.length > 1 ? "s" : ""}: ${isolated.join(", ")}`,
    });
    suggestions.push(`Connect or remove isolated nodes: ${isolated.join(", ")}.`);
  }

  for (const node of graph.nodes) {
    const neighbours = new Set(
      graph.edges.flatMap((e) => (e.source === node.id ? [e.target] : e.target === node.id ? [e.source] : [])),
    );
    neighbours.delete(node.id);
    if (neighbours.size >= COUPLING_THRESHOLD) {
      findings.push({
        rule: "high-coupling",
        severity: "warning",
        nodes: [node.id],
        message: `${node.id} is coupled with ${neighbours.size} nodes (threshold ${COUPLING_THRESHOLD})`,
      });
      suggestions.push(`Split ${node.id} or put a gateway/queue in front of it to reduce coupling.`);
    }
  }

  return {
    valid: findings.length === 0,
    findings,
    suggestion: suggestions.length > 0 ? suggestions.join("\n") : "No issues found.",
  };
}

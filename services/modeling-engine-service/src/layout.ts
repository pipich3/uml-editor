import dagre from "@dagrejs/dagre";
import type { DiagramGraph, DiagramNode } from "@uml/shared";

export const NODE_WIDTH = 160;
export const NODE_HEIGHT = 60;
const GAP = 40;

function overlaps(a: DiagramNode, b: DiagramNode): boolean {
  return (
    a.x < b.x + NODE_WIDTH + GAP &&
    b.x < a.x + NODE_WIDTH + GAP &&
    a.y < b.y + NODE_HEIGHT + GAP &&
    b.y < a.y + NODE_HEIGHT + GAP
  );
}

function dagrePositions(graph: DiagramGraph): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "LR", nodesep: GAP, ranksep: GAP * 2, marginx: GAP, marginy: GAP });
  g.setDefaultEdgeLabel(() => ({}));
  for (const node of graph.nodes) g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const edge of graph.edges) g.setEdge(edge.source, edge.target);
  dagre.layout(g);

  const positions = new Map<string, { x: number; y: number }>();
  for (const node of graph.nodes) {
    const { x, y } = g.node(node.id);
    positions.set(node.id, { x: Math.round(x - NODE_WIDTH / 2), y: Math.round(y - NODE_HEIGHT / 2) });
  }
  return positions;
}

export function layout(graph: DiagramGraph, prevGraph?: DiagramGraph): DiagramGraph {
  const previous = new Map((prevGraph?.nodes ?? []).map((node) => [node.id, node]));
  const placed: DiagramNode[] = [];
  const pending: DiagramNode[] = [];

  for (const node of graph.nodes) {
    const prev = previous.get(node.id);
    if (prev) placed.push({ ...node, x: prev.x, y: prev.y });
    else pending.push(node);
  }

  if (pending.length > 0) {
    const proposed = dagrePositions(graph);
    for (const node of pending) {
      const candidate = { ...node, ...proposed.get(node.id)! };
      while (placed.some((other) => overlaps(candidate, other))) {
        candidate.y += NODE_HEIGHT + GAP;
      }
      placed.push(candidate);
    }
  }

  const byId = new Map(placed.map((node) => [node.id, node]));
  return { nodes: graph.nodes.map((node) => byId.get(node.id)!), edges: graph.edges };
}

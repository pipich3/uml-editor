import { useEffect } from "react";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
} from "@xyflow/react";
import type { DiagramEdge, DiagramGraph } from "@uml/shared";

interface Props {
  graph: DiagramGraph;
  readOnly: boolean;
  flaggedNodes: string[];
  onGraphChange: (graph: DiagramGraph) => void;
}

const ID_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function toFlowNodes(graph: DiagramGraph, flagged: Set<string>): Node[] {
  return graph.nodes.map((n) => ({
    id: n.id,
    position: { x: n.x, y: n.y },
    data: { label: n.label },
    className: flagged.has(n.id) ? "node-flagged" : undefined,
  }));
}

function toFlowEdges(graph: DiagramGraph): Edge[] {
  return graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));
}

function nextNodeId(graph: DiagramGraph): string {
  const taken = new Set(graph.nodes.map((n) => n.id));
  let i = graph.nodes.length + 1;
  while (taken.has(`N${i}`)) i++;
  return `N${i}`;
}

export function Canvas({ graph, readOnly, flaggedNodes, onGraphChange }: Props) {
  const flaggedKey = flaggedNodes.join(",");
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(toFlowNodes(graph, new Set(flaggedNodes)));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(toFlowEdges(graph));

  useEffect(() => {
    setNodes(toFlowNodes(graph, new Set(flaggedKey ? flaggedKey.split(",") : [])));
    setEdges(toFlowEdges(graph));
  }, [graph, flaggedKey, setNodes, setEdges]);

  const addNode = () => {
    const suggested = nextNodeId(graph);
    const id = window.prompt("Node id (letters, digits, _):", suggested)?.trim();
    if (!id) return;
    if (!ID_RE.test(id) || graph.nodes.some((n) => n.id === id)) {
      window.alert(`Invalid or duplicate id: ${id}`);
      return;
    }
    const label = window.prompt("Label:", id)?.trim() || id;
    const maxY = graph.nodes.reduce((max, n) => Math.max(max, n.y), 0);
    onGraphChange({ ...graph, nodes: [...graph.nodes, { id, label, x: 40, y: graph.nodes.length ? maxY + 120 : 40 }] });
  };

  return (
    <div className="canvas">
      {!readOnly && (
        <div className="canvas-toolbar">
          <button onClick={addNode}>+ Node</button>
          <span className="hint">Drag from a node handle to connect · double-click to rename · select + Delete to remove</span>
        </div>
      )}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable={!readOnly}
        deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
        onNodeDragStop={(_event, _node, dragged) => {
          const positions = new Map(dragged.map((n) => [n.id, n.position]));
          onGraphChange({
            ...graph,
            nodes: graph.nodes.map((n) => {
              const p = positions.get(n.id);
              return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n;
            }),
          });
        }}
        onConnect={(connection) => {
          const edge: DiagramEdge = { id: `new-${Date.now()}`, source: connection.source, target: connection.target };
          onGraphChange({ ...graph, edges: [...graph.edges, edge] });
        }}
        onDelete={({ nodes: removedNodes, edges: removedEdges }) => {
          const nodeIds = new Set(removedNodes.map((n) => n.id));
          const edgeIds = new Set(removedEdges.map((e) => e.id));
          onGraphChange({
            nodes: graph.nodes.filter((n) => !nodeIds.has(n.id)),
            edges: graph.edges.filter((e) => !edgeIds.has(e.id) && !nodeIds.has(e.source) && !nodeIds.has(e.target)),
          });
        }}
        onNodeDoubleClick={(_event, node) => {
          if (readOnly) return;
          const current = graph.nodes.find((n) => n.id === node.id);
          const label = window.prompt("Label:", current?.label ?? node.id);
          if (label === null || !current) return;
          onGraphChange({ ...graph, nodes: graph.nodes.map((n) => (n.id === node.id ? { ...n, label: label.trim() || n.id } : n)) });
        }}
        onEdgeDoubleClick={(_event, edge) => {
          if (readOnly) return;
          const current = graph.edges.find((e) => e.id === edge.id);
          const label = window.prompt("Edge label (empty to clear):", current?.label ?? "");
          if (label === null || !current) return;
          onGraphChange({
            ...graph,
            edges: graph.edges.map((e) => {
              if (e.id !== edge.id) return e;
              const { label: _old, ...rest } = e;
              return label.trim() ? { ...rest, label: label.trim() } : rest;
            }),
          });
        }}
        fitView
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

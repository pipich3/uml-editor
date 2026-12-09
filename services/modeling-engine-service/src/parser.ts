import type { DiagramEdge, DiagramGraph, DiagramNode, ParseError } from "@uml/shared";

export type ParseResult = { ok: true; graph: DiagramGraph } | { ok: false; errors: ParseError[] };

const ID = "[A-Za-z_][A-Za-z0-9_]*";
const NODE_RE = new RegExp(`^node\\s+(${ID})(?:\\s+"((?:[^"\\\\]|\\\\.)*)")?$`);
const EDGE_RE = new RegExp(`^(${ID})\\s*->\\s*(${ID})(?:\\s*:\\s*(.*))?$`);

function unescapeLabel(raw: string): string {
  return raw.replace(/\\(.)/g, "$1");
}

function escapeLabel(label: string): string {
  return label.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function singleLine(text: string): string {
  return text.replace(/\s*\r?\n\s*/g, " ").trim();
}

export function parse(dsl: string): ParseResult {
  const nodes = new Map<string, DiagramNode>();
  const declared = new Set<string>();
  const edges: DiagramEdge[] = [];
  const pairCounts = new Map<string, number>();
  const errors: ParseError[] = [];

  const ensureNode = (id: string) => {
    if (!nodes.has(id)) nodes.set(id, { id, label: id, x: 0, y: 0 });
  };

  dsl.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    const lineNo = index + 1;
    if (line === "" || line.startsWith("#")) return;

    const nodeMatch = NODE_RE.exec(line);
    if (nodeMatch) {
      const [, id, rawLabel] = nodeMatch;
      if (declared.has(id)) {
        errors.push({ line: lineNo, message: `Node "${id}" is already declared` });
        return;
      }
      declared.add(id);
      ensureNode(id);
      nodes.get(id)!.label = rawLabel === undefined ? id : unescapeLabel(rawLabel);
      return;
    }

    const edgeMatch = EDGE_RE.exec(line);
    if (edgeMatch) {
      const [, source, target, rawLabel] = edgeMatch;
      ensureNode(source);
      ensureNode(target);
      const pair = `${source}->${target}`;
      const n = (pairCounts.get(pair) ?? 0) + 1;
      pairCounts.set(pair, n);
      const label = rawLabel?.trim();
      edges.push({ id: `${pair}#${n}`, source, target, ...(label ? { label } : {}) });
      return;
    }

    errors.push({ line: lineNo, message: `Cannot parse line: "${line}"` });
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, graph: { nodes: [...nodes.values()], edges } };
}

export function generate(graph: DiagramGraph): string {
  const nodeLines = graph.nodes.map((node) => {
    const label = singleLine(node.label);
    return label === "" || label === node.id ? `node ${node.id}` : `node ${node.id} "${escapeLabel(label)}"`;
  });
  const edgeLines = graph.edges.map((edge) => {
    const label = edge.label ? singleLine(edge.label) : "";
    return label ? `${edge.source} -> ${edge.target} : ${label}` : `${edge.source} -> ${edge.target}`;
  });

  const sections = [nodeLines, edgeLines].filter((lines) => lines.length > 0).map((lines) => lines.join("\n"));
  return sections.length > 0 ? `${sections.join("\n\n")}\n` : "";
}

export function isValidId(id: string): boolean {
  return new RegExp(`^${ID}$`).test(id);
}

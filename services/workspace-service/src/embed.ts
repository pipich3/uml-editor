import type { DiagramNode, DiagramState } from "@uml/shared";

const NODE_W = 160;
const NODE_H = 60;
const PAD = 40;

function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function borderPoint(from: DiagramNode, to: DiagramNode): { x: number; y: number } {
  const cx = from.x + NODE_W / 2;
  const cy = from.y + NODE_H / 2;
  const dx = to.x + NODE_W / 2 - cx;
  const dy = to.y + NODE_H / 2 - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const scale = Math.min(Math.abs(NODE_W / 2 / (dx || 1e-9)), Math.abs(NODE_H / 2 / (dy || 1e-9)));
  return { x: cx + dx * scale, y: cy + dy * scale };
}

export function renderSvg(state: DiagramState): string {
  const { nodes, edges } = state.graph;
  if (nodes.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 80" role="img" aria-label="Empty diagram"><text x="160" y="45" text-anchor="middle" fill="#6e7781" font-family="system-ui, sans-serif" font-size="14">Empty diagram</text></svg>`;
  }

  const minX = Math.min(...nodes.map((n) => n.x)) - PAD;
  const minY = Math.min(...nodes.map((n) => n.y)) - PAD;
  const maxX = Math.max(...nodes.map((n) => n.x + NODE_W)) + PAD;
  const maxY = Math.max(...nodes.map((n) => n.y + NODE_H)) + PAD;
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const edgeMarkup = edges.map((e) => {
    const source = byId.get(e.source);
    const target = byId.get(e.target);
    if (!source || !target) return "";
    let path: string;
    let labelX: number;
    let labelY: number;
    let anchor = "middle";
    if (source === target) {
      const x = source.x + NODE_W;
      const y = source.y + NODE_H / 2;
      path = `M ${x} ${y - 14} C ${x + 45} ${y - 34}, ${x + 45} ${y + 34}, ${x} ${y + 14}`;
      labelX = x + 38;
      labelY = y + 4;
      anchor = "start";
    } else {
      const a = borderPoint(source, target);
      const b = borderPoint(target, source);
      path = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      labelX = (a.x + b.x) / 2;
      labelY = (a.y + b.y) / 2 - 6;
    }
    const label = e.label
      ? `<text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}" class="edge-label">${esc(e.label)}</text>`
      : "";
    return `<g><path d="${path}" class="edge" marker-end="url(#arrow)"/>${label}</g>`;
  });

  const nodeMarkup = nodes.map(
    (n) =>
      `<g><title>${esc(n.id)}</title><rect x="${n.x}" y="${n.y}" width="${NODE_W}" height="${NODE_H}" rx="6" class="node"/><text x="${n.x + NODE_W / 2}" y="${n.y + NODE_H / 2 + 5}" text-anchor="middle" class="node-label">${esc(n.label)}</text></g>`,
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}" role="img" aria-label="Diagram ${esc(state.id)}">`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#57606a"/></marker>`,
    `<style>.node{fill:#fff;stroke:#1f2328;stroke-width:1.2}.node-label{font:14px system-ui,sans-serif;fill:#1f2328}.edge{fill:none;stroke:#57606a;stroke-width:1.4}.edge-label{font:12px system-ui,sans-serif;fill:#57606a;paint-order:stroke;stroke:#fff;stroke-width:4px}</style></defs>`,
    ...edgeMarkup,
    ...nodeMarkup,
    `</svg>`,
  ].join("");
}

export function renderEmbedPage(state: DiagramState): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(state.id)} · UML diagram</title>
<style>html,body{margin:0;height:100%;background:#fff}body{display:flex;flex-direction:column}main{flex:1;display:flex;align-items:center;justify-content:center;padding:8px;min-height:0}svg{max-width:100%;max-height:100%}footer{font:11px system-ui,sans-serif;color:#6e7781;padding:4px 8px;text-align:right}</style>
</head>
<body>
<main>${renderSvg(state)}</main>
<footer>${esc(state.id)} · v${state.version} · read-only</footer>
</body>
</html>
`;
}

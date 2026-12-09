import { test } from "node:test";
import assert from "node:assert/strict";
import { renderEmbedPage, renderSvg } from "./embed";

const state = {
  id: "demo",
  dsl: "",
  version: 3,
  graph: {
    nodes: [
      { id: "GW", label: "API <Gateway> & Co", x: 40, y: 40 },
      { id: "Auth", label: "Auth", x: 280, y: 40 },
    ],
    edges: [
      { id: "GW->Auth#1", source: "GW", target: "Auth", label: "JWT" },
      { id: "Auth->Auth#1", source: "Auth", target: "Auth" },
    ],
  },
};

test("renders a box per node, an arrow per edge and escapes labels", () => {
  const svg = renderSvg(state);
  assert.equal(svg.match(/<rect /g)?.length, 2);
  assert.equal(svg.match(/marker-end="url\(#arrow\)"/g)?.length, 2);
  assert.match(svg, /API &lt;Gateway&gt; &amp; Co/);
  assert.doesNotMatch(svg, /<Gateway>/);
  assert.match(svg, />JWT</);
});

test("arrow between side-by-side nodes starts and ends on box borders", () => {
  const svg = renderSvg(state);
  assert.match(svg, /M 200\.0 70\.0 L 280\.0 70\.0/);
});

test("empty diagram renders a placeholder", () => {
  assert.match(renderSvg({ ...state, graph: { nodes: [], edges: [] } }), /Empty diagram/);
});

test("embed page wraps the SVG without editing controls", () => {
  const html = renderEmbedPage(state);
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<svg /);
  assert.match(html, /demo · v3 · read-only/);
  assert.doesNotMatch(html, /<textarea|<button|<script/);
});

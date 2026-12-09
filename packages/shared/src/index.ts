export interface DiagramNode {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface DiagramEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface DiagramGraph {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export interface ParseError {
  line: number;
  message: string;
}

export interface ParseRequest {
  dsl: string;
  prevGraph?: DiagramGraph;
}

export type ParseResponse = DiagramGraph | { errors: ParseError[] };

export interface GenerateResponse {
  dsl: string;
}

export type UserRole = "editor" | "viewer";

export interface DiagramState {
  id: string;
  dsl: string;
  graph: DiagramGraph;
  version: number;
}

export type ClientMessage =
  | { type: "DSL_UPDATE"; dsl: string; baseVersion: number }
  | { type: "GRAPH_UPDATE"; graph: DiagramGraph; baseVersion: number };

export type SystemEvent =
  | { kind: "drift"; payload: DriftDetectedEvent }
  | { kind: "committed"; payload: { sha: string; message: string } }
  | { kind: "pr-opened"; payload: { prId: string } };

export type ServerMessage =
  | ({ type: "STATE"; originClientId: string | null } & DiagramState)
  | { type: "PARSE_ERROR"; errors: ParseError[] }
  | { type: "ERROR"; code: number; message: string }
  | ({ type: "SYSTEM_EVENT" } & SystemEvent);

export type LintSeverity = "info" | "warning" | "error";

export interface LintFinding {
  rule: string;
  severity: LintSeverity;
  nodes: string[];
  message: string;
}

export interface LintResponse {
  valid: boolean;
  findings: LintFinding[];
  suggestion: string;
}

export interface DiagramSavedEvent {
  diagramId: string;
  sha: string;
  dsl: string;
  message: string;
}

export interface CommitInfo {
  diagramId: string;
  sha: string;
  message: string;
  file: string;
  at: string;
}

export interface SimulatePrResponse {
  prId: string;
}

export interface PrOpenedEvent {
  diagramId: string;
  prId: string;
  diffText: string;
}

export interface GraphDelta {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export interface DriftDetectedEvent {
  diagramId: string;
  prId: string;
  added: GraphDelta;
  removed: GraphDelta;
  suggestedDsl: string;
}

export const CHANNELS = {
  DIAGRAM_SAVED: "diagram.saved",
  VCS_PR_OPENED: "vcs.pr.opened",
  AI_DRIFT_DETECTED: "ai.drift.detected",
} as const;

export type Channel = (typeof CHANNELS)[keyof typeof CHANNELS];

export interface ChannelPayloads {
  [CHANNELS.DIAGRAM_SAVED]: DiagramSavedEvent;
  [CHANNELS.VCS_PR_OPENED]: PrOpenedEvent;
  [CHANNELS.AI_DRIFT_DETECTED]: DriftDetectedEvent;
}

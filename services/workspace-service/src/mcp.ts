import type { Request, Response } from "express";
import type { DiagramService } from "./diagrams";
import { DIAGRAM_ID_RE, parseRole } from "./roles";

type JsonRpcId = string | number | null;

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const FORBIDDEN = -32001;
const DSL_ERROR = -32002;

function rpcError(res: Response, id: JsonRpcId, code: number, message: string, data?: unknown) {
  res.json({ jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } });
}

export function mcpHandler(service: DiagramService) {
  return async (req: Request, res: Response) => {
    const body = req.body;
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      rpcError(res, null, PARSE_ERROR, "Expected a single JSON-RPC request object");
      return;
    }
    const id: JsonRpcId = body.id ?? null;
    if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
      rpcError(res, id, INVALID_REQUEST, "Invalid JSON-RPC 2.0 request");
      return;
    }

    const params = body.params ?? {};
    const diagramId = params.diagramId;
    if (typeof diagramId !== "string" || !DIAGRAM_ID_RE.test(diagramId)) {
      rpcError(res, id, INVALID_PARAMS, "params.diagramId must match [A-Za-z0-9_-]{1,64}");
      return;
    }

    switch (body.method) {
      case "get_diagram": {
        const { dsl, graph, version } = await service.get(diagramId);
        res.json({ jsonrpc: "2.0", id, result: { diagramId, dsl, graph, version } });
        return;
      }
      case "update_diagram": {
        if (parseRole(req.header("x-user-role")) !== "editor") {
          rpcError(res, id, FORBIDDEN, "Editor role required (X-User-Role: editor)");
          return;
        }
        if (typeof params.dsl !== "string") {
          rpcError(res, id, INVALID_PARAMS, "params.dsl must be a string");
          return;
        }
        const result = await service.applyDsl(diagramId, params.dsl, null);
        if (!result.ok) {
          rpcError(res, id, DSL_ERROR, "DSL has syntax errors", { errors: result.errors });
          return;
        }
        res.json({ jsonrpc: "2.0", id, result: { diagramId, version: result.state.version } });
        return;
      }
      default:
        rpcError(res, id, METHOD_NOT_FOUND, `Unknown method: ${body.method}`);
    }
  };
}

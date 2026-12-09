import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { ClientMessage, ServerMessage } from "@uml/shared";
import type { DiagramService } from "./diagrams";
import { UpstreamError } from "./http";
import { DIAGRAM_ID_RE, parseRole } from "./roles";

function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const msg = JSON.parse(raw);
    if (msg?.type === "DSL_UPDATE" && typeof msg.dsl === "string") return msg;
    if (msg?.type === "GRAPH_UPDATE" && Array.isArray(msg.graph?.nodes) && Array.isArray(msg.graph?.edges)) return msg;
  } catch {}
  return null;
}

export function attachWebSocket(server: Server, service: DiagramService): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const match = /^\/ws\/([^/]+)$/.exec(url.pathname);
    if (!match || !DIAGRAM_ID_RE.test(match[1])) {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }
    const diagramId = match[1];
    const role = parseRole(url.searchParams.get("role"));
    const clientId = url.searchParams.get("clientId") || randomUUID();
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, diagramId, role, clientId));
  });

  function onConnection(ws: WebSocket, diagramId: string, role: string, clientId: string): void {
    const send = (message: ServerMessage) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    };
    const unsubscribe = service.subscribe(diagramId, send);
    ws.on("close", unsubscribe);

    ws.on("message", async (raw) => {
      const message = parseClientMessage(raw.toString());
      if (!message) {
        send({ type: "ERROR", code: 400, message: "Unknown or malformed message" });
        return;
      }
      if (role !== "editor") {
        send({ type: "ERROR", code: 403, message: "Viewer role cannot edit the diagram" });
        return;
      }
      try {
        const result =
          message.type === "DSL_UPDATE"
            ? await service.applyDsl(diagramId, message.dsl, clientId)
            : await service.applyGraph(diagramId, message.graph, clientId);
        if (!result.ok) send({ type: "PARSE_ERROR", errors: result.errors });
      } catch (err) {
        const code = err instanceof UpstreamError ? err.status : 500;
        send({ type: "ERROR", code, message: (err as Error).message });
      }
    });

    service
      .get(diagramId)
      .then((state) => send({ type: "STATE", ...state, originClientId: null }))
      .catch((err) => send({ type: "ERROR", code: 500, message: (err as Error).message }));
  }
}

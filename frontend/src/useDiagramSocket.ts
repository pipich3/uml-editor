import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClientMessage,
  DiagramGraph,
  DiagramState,
  DriftDetectedEvent,
  ParseError,
  ServerMessage,
  UserRole,
} from "@uml/shared";
import { CLIENT_ID, DIAGRAM_ID, WS_URL } from "./config";

export type ConnectionStatus = "connecting" | "open" | "closed";

export interface LogEntry {
  at: Date;
  level: "info" | "error";
  text: string;
}

export function useDiagramSocket(role: UserRole) {
  const [state, setState] = useState<DiagramState | null>(null);
  const [originClientId, setOriginClientId] = useState<string | null>(null);
  const [errors, setErrors] = useState<ParseError[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [drift, setDrift] = useState<DriftDetectedEvent | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const versionRef = useRef(-1);

  const addLog = useCallback((level: LogEntry["level"], text: string) => {
    setLog((entries) => [{ at: new Date(), level, text }, ...entries].slice(0, 50));
  }, []);

  useEffect(() => {
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      setStatus("connecting");
      const ws = new WebSocket(`${WS_URL}/ws/${DIAGRAM_ID}?role=${role}&clientId=${CLIENT_ID}`);
      socketRef.current = ws;

      ws.onopen = () => {
        setStatus("open");
        addLog("info", `Connected to "${DIAGRAM_ID}" as ${role}`);
      };

      ws.onmessage = (event) => {
        const message = JSON.parse(event.data) as ServerMessage;
        switch (message.type) {
          case "STATE": {
            if (message.version <= versionRef.current) return;
            versionRef.current = message.version;
            const { type: _type, originClientId: origin, ...next } = message;
            setState(next);
            setOriginClientId(origin);
            if (origin === CLIENT_ID) setErrors([]);
            break;
          }
          case "PARSE_ERROR":
            setErrors(message.errors);
            break;
          case "ERROR":
            addLog("error", `${message.code}: ${message.message}`);
            break;
          case "SYSTEM_EVENT":
            if (message.kind === "committed") {
              addLog("info", `Committed ${message.payload.sha.slice(0, 7)} "${message.payload.message}"`);
            } else if (message.kind === "pr-opened") {
              addLog("info", `${message.payload.prId} opened, waiting for the AI agent…`);
            } else {
              setDrift(message.payload);
              addLog("info", `Drift detected in ${message.payload.prId}`);
            }
            break;
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setStatus("closed");
        retry = setTimeout(connect, 1000);
      };
    };

    versionRef.current = -1;
    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      socketRef.current?.close();
    };
  }, [role, addLog]);

  const send = useCallback((message: ClientMessage) => {
    const ws = socketRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }, []);

  const sendDsl = useCallback(
    (dsl: string) => send({ type: "DSL_UPDATE", dsl, baseVersion: versionRef.current }),
    [send],
  );
  const sendGraph = useCallback(
    (graph: DiagramGraph) => send({ type: "GRAPH_UPDATE", graph, baseVersion: versionRef.current }),
    [send],
  );

  const clearDrift = useCallback(() => setDrift(null), []);

  return { state, originClientId, errors, status, log, drift, clearDrift, addLog, sendDsl, sendGraph };
}

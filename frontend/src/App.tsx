import { useEffect, useRef, useState } from "react";
import type { LintResponse, UserRole } from "@uml/shared";
import { commitDiagram, lintDiagram, simulatePr } from "./api";
import { Canvas } from "./Canvas";
import { API_URL, DIAGRAM_ID, DSL_DEBOUNCE_MS } from "./config";
import { DriftAlert } from "./DriftAlert";
import { DslEditor } from "./DslEditor";
import { LintPanel } from "./LintPanel";
import { useDiagramSocket } from "./useDiagramSocket";

const EMPTY_GRAPH = { nodes: [], edges: [] };

export default function App() {
  const [role, setRole] = useState<UserRole>("editor");
  const { state, errors, status, log, drift, clearDrift, addLog, sendDsl, sendGraph } = useDiagramSocket(role);
  const [text, setText] = useState("");
  const pendingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readOnly = role !== "editor";
  const [lint, setLint] = useState<{ result: LintResponse; version: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name);
    try {
      await action();
    } catch (err) {
      addLog("error", (err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const runLint = () =>
    run("lint", async () => {
      const version = state?.version ?? 0;
      setLint({ result: await lintDiagram(role), version });
    });

  const runCommit = () => {
    const message = window.prompt("Commit message:", `Update diagram v${state?.version ?? 0}`);
    if (message === null) return;
    void run("commit", async () => {
      await commitDiagram(role, message);
    });
  };

  const runSimulatePr = () =>
    run("pr", async () => {
      await simulatePr(role);
    });

  const applyDrift = () => {
    if (!drift) return;
    clearTimeout(pendingRef.current ?? undefined);
    pendingRef.current = null;
    sendDsl(drift.suggestedDsl);
    clearDrift();
  };

  useEffect(() => {
    if (state && pendingRef.current === null) setText(state.dsl);
  }, [state]);

  useEffect(() => () => clearTimeout(pendingRef.current ?? undefined), []);

  const onTextChange = (value: string) => {
    setText(value);
    clearTimeout(pendingRef.current ?? undefined);
    pendingRef.current = setTimeout(() => {
      pendingRef.current = null;
      sendDsl(value);
    }, DSL_DEBOUNCE_MS);
  };

  return (
    <div className="app">
      <header className="topbar">
        <strong>UML Editor</strong>
        <span className="muted">diagram: {DIAGRAM_ID}</span>
        <span className={`status status-${status}`}>{status}</span>
        <span className="muted">v{state?.version ?? "–"}</span>
        <button onClick={runLint} disabled={busy !== null || status !== "open"}>
          {busy === "lint" ? "Linting…" : "AI Lint"}
        </button>
        <button onClick={runCommit} disabled={busy !== null || readOnly || status !== "open"}>
          {busy === "commit" ? "Committing…" : "Save & Commit"}
        </button>
        <button onClick={runSimulatePr} disabled={busy !== null || readOnly || status !== "open"}>
          {busy === "pr" ? "Opening PR…" : "Simulate PR Drift"}
        </button>
        <a href={`${API_URL}/embed/${DIAGRAM_ID}`} target="_blank" rel="noreferrer">
          Embed ↗
        </a>
        <label className="role">
          Role
          <select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
            <option value="editor">editor</option>
            <option value="viewer">viewer</option>
          </select>
        </label>
      </header>
      <main className="split">
        <section className="pane">
          <DslEditor value={text} errors={errors} readOnly={readOnly} onChange={onTextChange} />
        </section>
        <section className="pane">
          <Canvas
            graph={state?.graph ?? EMPTY_GRAPH}
            readOnly={readOnly}
            flaggedNodes={lint ? lint.result.findings.flatMap((f) => f.nodes) : []}
            onGraphChange={sendGraph}
          />
          {drift && <DriftAlert drift={drift} canApply={!readOnly} onApply={applyDrift} onDismiss={clearDrift} />}
          {lint && (
            <LintPanel result={lint.result} stale={lint.version !== state?.version} onClose={() => setLint(null)} />
          )}
        </section>
      </main>
      <footer className="log">
        {log.slice(0, 5).map((entry, i) => (
          <div key={i} className={entry.level === "error" ? "log-error" : undefined}>
            {entry.at.toLocaleTimeString()} {entry.text}
          </div>
        ))}
      </footer>
    </div>
  );
}

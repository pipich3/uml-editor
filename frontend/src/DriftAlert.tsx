import type { DriftDetectedEvent } from "@uml/shared";

interface Props {
  drift: DriftDetectedEvent;
  canApply: boolean;
  onApply: () => void;
  onDismiss: () => void;
}

export function DriftAlert({ drift, canApply, onApply, onDismiss }: Props) {
  const { nodes, edges } = drift.added;
  return (
    <aside className="drift-alert" role="alert">
      <header>
        <strong>Architecture drift in {drift.prId}</strong>
        <button className="link" onClick={onDismiss}>
          dismiss
        </button>
      </header>
      <p>The code in this PR has elements the diagram does not:</p>
      <ul>
        {nodes.map((n) => (
          <li key={n.id}>
            new service <code>{n.id}</code>
            {n.label !== n.id && ` (${n.label})`}
          </li>
        ))}
        {edges.map((e) => (
          <li key={e.id}>
            new dependency <code>{`${e.source} -> ${e.target}`}</code>
            {e.label && ` : ${e.label}`}
          </li>
        ))}
      </ul>
      <button onClick={onApply} disabled={!canApply} title={canApply ? undefined : "Editor role required"}>
        Apply suggestion
      </button>
    </aside>
  );
}

import type { LintResponse } from "@uml/shared";

interface Props {
  result: LintResponse;
  stale: boolean;
  onClose: () => void;
}

export function LintPanel({ result, stale, onClose }: Props) {
  return (
    <aside className="lint-panel">
      <header>
        <strong>AI Lint</strong>
        <span className={result.valid ? "lint-ok" : "lint-bad"}>
          {result.valid ? "no issues" : `${result.findings.length} finding${result.findings.length > 1 ? "s" : ""}`}
        </span>
        {stale && <span className="muted">diagram changed since this check</span>}
        <button className="link" onClick={onClose}>
          close
        </button>
      </header>
      {result.findings.length > 0 && (
        <ul>
          {result.findings.map((f, i) => (
            <li key={i} className={`sev-${f.severity}`}>
              <code>{f.rule}</code> {f.message}
            </li>
          ))}
        </ul>
      )}
      <p className="suggestion">{result.suggestion}</p>
    </aside>
  );
}

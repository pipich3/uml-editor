import { useRef } from "react";
import type { ParseError } from "@uml/shared";

interface Props {
  value: string;
  errors: ParseError[];
  readOnly: boolean;
  onChange: (value: string) => void;
}

export function DslEditor({ value, errors, readOnly, onChange }: Props) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const errorLines = new Map(errors.map((e) => [e.line, e.message]));
  const lineCount = Math.max(1, value.split("\n").length);

  return (
    <div className="editor">
      <div className="editor-body">
        <div className="gutter" ref={gutterRef} aria-hidden>
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className={errorLines.has(i + 1) ? "gutter-line error" : "gutter-line"} title={errorLines.get(i + 1)}>
              {i + 1}
            </div>
          ))}
        </div>
        <textarea
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => {
            if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
          }}
          placeholder={'node GW "API Gateway"\nGW -> Auth : JWT Check'}
        />
      </div>
      {errors.length > 0 && (
        <ul className="errors">
          {errors.map((e) => (
            <li key={`${e.line}:${e.message}`}>
              Line {e.line}: {e.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

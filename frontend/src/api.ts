import type { LintResponse, SimulatePrResponse, UserRole } from "@uml/shared";
import { API_URL, DIAGRAM_ID } from "./config";

async function post<T>(path: string, role: UserRole, body: unknown = {}): Promise<T> {
  const res = await fetch(`${API_URL}/api/diagrams/${DIAGRAM_ID}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-user-role": role },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `${path} failed: ${res.status}`);
  return data as T;
}

export const lintDiagram = (role: UserRole) => post<LintResponse>("/lint", role);

export const commitDiagram = (role: UserRole, message: string) =>
  post<{ sha: string; message: string }>("/commit", role, { message });

export const simulatePr = (role: UserRole) => post<SimulatePrResponse>("/simulate-pr", role);

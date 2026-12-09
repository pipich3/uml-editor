import type { LintResponse } from "@uml/shared";
import { postJson, UpstreamError } from "./http";

export function createAiAgentClient(baseUrl: string) {
  return {
    async lint(dsl: string): Promise<LintResponse> {
      const res = await postJson("ai-agent", `${baseUrl}/lint`, { dsl });
      if (res.status === 422) throw new UpstreamError("Stored DSL is not valid", 422);
      return (await res.json()) as LintResponse;
    },
  };
}

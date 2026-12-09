import type { LintFinding } from "@uml/shared";

export interface AdviceRequest {
  findings: LintFinding[];
  ruleBasedAdvice: string;
}

export interface ArchitectureAdvisor {
  advise(request: AdviceRequest): Promise<string>;
}

export interface LlmPrompt {
  system: string;
  user: string;
}

export type LlmTransport = (prompt: LlmPrompt) => Promise<unknown>;

export class LlmFormatError extends Error {}

const SYSTEM_PROMPT =
  "You are a software architecture reviewer. Given lint findings for a component diagram, reply with short, concrete refactoring advice.";

export function buildPrompt({ findings, ruleBasedAdvice }: AdviceRequest): LlmPrompt {
  const lines = findings.map((f) => `- [${f.severity}] ${f.rule}: ${f.message}`);
  return { system: SYSTEM_PROMPT, user: `Findings:\n${lines.join("\n")}\n\nRule-based hints:\n${ruleBasedAdvice}` };
}

export function extractText(response: unknown): string {
  const r = response as {
    choices?: { message?: { content?: unknown } }[];
    content?: { type?: string; text?: unknown }[];
  } | null;
  const chat = r?.choices?.[0]?.message?.content;
  if (typeof chat === "string" && chat.trim()) return chat.trim();
  if (Array.isArray(r?.content)) {
    const text = r.content
      .filter((block) => block?.type === "text" && typeof block.text === "string")
      .map((block) => block.text as string)
      .join("\n")
      .trim();
    if (text) return text;
  }
  throw new LlmFormatError("Unrecognized LLM response format");
}

export class LlmAdvisor implements ArchitectureAdvisor {
  constructor(
    private readonly transport: LlmTransport,
    private readonly log: (message: string) => void = console.warn,
  ) {}

  async advise(request: AdviceRequest): Promise<string> {
    if (request.findings.length === 0) return request.ruleBasedAdvice;
    try {
      return extractText(await this.transport(buildPrompt(request)));
    } catch (err) {
      this.log(`LLM advice unavailable, using rule-based advice: ${(err as Error).message}`);
      return request.ruleBasedAdvice;
    }
  }
}

export const mockTransport: LlmTransport = async ({ user }) => {
  const hints = user.split("Rule-based hints:\n")[1] ?? "";
  return { content: [{ type: "text", text: `AI review (mock LLM):\n${hints}` }] };
};

export function createAdvisor(): ArchitectureAdvisor {
  return new LlmAdvisor(mockTransport);
}

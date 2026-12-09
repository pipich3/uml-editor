import { test } from "node:test";
import assert from "node:assert/strict";
import type { LintFinding } from "@uml/shared";
import { LlmAdvisor, extractText, mockTransport, type LlmTransport } from "./llm";

const findings: LintFinding[] = [
  { rule: "cyclic-dependency", severity: "warning", nodes: ["A", "B"], message: "Cyclic dependency: A → B → A" },
];
const request = { findings, ruleBasedAdvice: "Break the cycle A → B → A." };
const silent = () => {};

test("extractText understands chat-completions and content-block response formats", () => {
  assert.equal(extractText({ choices: [{ message: { content: " advice " } }] }), "advice");
  assert.equal(
    extractText({ content: [{ type: "text", text: "part 1" }, { type: "tool_use" }, { type: "text", text: "part 2" }] }),
    "part 1\npart 2",
  );
  assert.throws(() => extractText({ output: "?" }), /Unrecognized/);
  assert.throws(() => extractText(null), /Unrecognized/);
});

test("advisor returns the provider text translated into plain advice", async () => {
  const advisor = new LlmAdvisor(async () => ({ choices: [{ message: { content: "Use an event bus." } }] }), silent);
  assert.equal(await advisor.advise(request), "Use an event bus.");
});

test("advisor falls back to rule-based advice on provider errors or unknown formats", async () => {
  const failing: LlmTransport = async () => {
    throw new Error("429 rate limited");
  };
  const logged: string[] = [];
  assert.equal(await new LlmAdvisor(failing, (m) => logged.push(m)).advise(request), request.ruleBasedAdvice);
  assert.match(logged[0], /429/);
  assert.equal(await new LlmAdvisor(async () => ({ weird: true }), silent).advise(request), request.ruleBasedAdvice);
});

test("advisor skips the provider when there are no findings", async () => {
  let called = false;
  const advisor = new LlmAdvisor(async () => {
    called = true;
    return {};
  }, silent);
  assert.equal(await advisor.advise({ findings: [], ruleBasedAdvice: "No issues found." }), "No issues found.");
  assert.equal(called, false);
});

test("mock transport answers in the content-block format with the rule-based hints", async () => {
  assert.equal(await new LlmAdvisor(mockTransport, silent).advise(request), "AI review (mock LLM):\nBreak the cycle A → B → A.");
});

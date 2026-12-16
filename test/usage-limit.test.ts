import { describe, expect, it } from "vitest";
import BUILDER from "../.github/workflows/builder.yml?raw";
import { hitUsageLimit } from "../scripts/usage-limit";

const BUILDER_STEPS = BUILDER.split(/\n {6}- /);

function builderStep(marker: string): string {
  const matches = BUILDER_STEPS.filter((step) => step.includes(marker));
  expect(matches).toHaveLength(1);
  return matches[0] ?? "";
}

const INIT = { type: "system", subtype: "init" };

const USAGE_LIMIT_RUN = [
  INIT,
  {
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text: "You've hit your weekly limit · resets Dec 16, 7pm (UTC)" }] },
    error: "rate_limit",
    is_api_error_message: true,
    api_error_status: 429,
    api_error: "usage_limit_reached",
  },
  {
    type: "result",
    subtype: "success",
    is_error: true,
    num_turns: 1,
    terminal_reason: "api_error",
    api_error_status: 429,
    api_error_type: "rate_limit_error",
    api_error: "usage_limit_reached",
    result: "You've hit your weekly limit · resets Dec 16, 7pm (UTC)",
  },
];

const MAX_TURNS_RUN = [
  INIT,
  { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Still working on the upload form." }] } },
  { type: "result", subtype: "error_max_turns", is_error: true, num_turns: 200 },
];

const SERVER_ERROR_RUN = [
  INIT,
  { type: "result", subtype: "success", is_error: true, num_turns: 3, api_error_status: 500, api_error_type: "api_error", result: "API Error: 500" },
];

describe("hitUsageLimit", () => {
  it("is true when the run ended at the usage limit", () => {
    expect(hitUsageLimit(JSON.stringify(USAGE_LIMIT_RUN))).toBe(true);
  });

  it("is false for a run that failed for another reason", () => {
    expect(hitUsageLimit(JSON.stringify(MAX_TURNS_RUN))).toBe(false);
    expect(hitUsageLimit(JSON.stringify(SERVER_ERROR_RUN))).toBe(false);
  });

  it("goes by the last result, not a limit the run got past", () => {
    const resumed = [...USAGE_LIMIT_RUN, ...MAX_TURNS_RUN];
    expect(hitUsageLimit(JSON.stringify(resumed))).toBe(false);
  });

  it("is false when the execution file is missing, empty or cut short", () => {
    expect(hitUsageLimit(undefined)).toBe(false);
    expect(hitUsageLimit("")).toBe(false);
    expect(hitUsageLimit("[]")).toBe(false);
    expect(hitUsageLimit(JSON.stringify(USAGE_LIMIT_RUN).slice(0, -20))).toBe(false);
  });
});

describe("the builder at a usage limit", () => {
  it("runs the check from main's copy, not the issue branch", () => {
    const checkout = builderStep("path: main");
    expect(checkout).toContain("ref: main");
    expect(builderStep("id: limit")).toContain('node main/scripts/usage-limit.ts "$EXECUTION_FILE"');
  });

  it("doesn't count an attempt", () => {
    expect(builderStep("<!-- builder-failure -->")).toContain("steps.limit.outputs.hit != 'true'");
  });

  it("puts the issue back in ready with the workflow's own token, so no new run starts", () => {
    const waiting = builderStep("<!-- builder-usage-limit -->");
    expect(waiting).toContain("if: always() && steps.limit.outputs.hit == 'true'");
    expect(waiting).toContain("WORKFLOW_TOKEN: ${{ github.token }}");
    expect(waiting).toContain('GH_TOKEN="$WORKFLOW_TOKEN" gh issue edit "$ISSUE" --remove-label in-progress --add-label ready');
  });

  it("comments only when the bot hasn't already said it is waiting", () => {
    const waiting = builderStep("<!-- builder-usage-limit -->");
    expect(waiting).toContain('select(.user.login == \\"${BOT}\\" and (.body | contains(\\"<!-- builder-usage-limit -->\\")))');
    expect(waiting).toMatch(/if \[ "\$notices" = 0 \]; then\n\s+gh issue comment/);
  });
});

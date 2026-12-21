import { fieldsOf, parseJson } from "./conversation";
import type { LocalTime, PlannedCall, Step, ToolCall } from "./protocol";

export type Args = Record<string, unknown>;
export type Planned = { steps: Step[] } | { problem: string };

export type Tool = {
  name: string;
  description: string;
  properties: Record<string, unknown>;
  required: string[];
  // Two calls planned from the same settings would undo each other, so only the first in a turn runs.
  oncePerTurn?: boolean;
  plan: (args: Args) => Planned;
};

export const problem = (text: string): Planned => ({ problem: text });
export const usesCompanyTheme = (): Planned =>
  problem("Nothing was changed. This event uses its company's theme, which sets its colour and logo, so they can't be changed here. Tell the host that, and don't offer anything in its place.");
export const needsPaidPlan = (action: string): Planned =>
  problem(`Nothing was changed. "${action}" comes with a paid plan. If that is what the host asked for, say so and offer the upgrade screen. If it isn't, tell them you can't do what they asked.`);
export const textSchema = (description: string, maxLength: number) => ({ type: "string", description, maxLength });
export const choiceSchema = (description: string, choices: readonly string[]) => ({ type: "string", description, enum: choices });

export function textArg(args: Args, name: string): string | null {
  const value = args[name];
  return typeof value === "string" ? value.trim() : null;
}

export function choiceArg<Choice extends string>(args: Args, name: string, choices: readonly Choice[]): Choice | null {
  return choices.find((choice) => choice === args[name]) ?? null;
}

type SaveOptions = { localTime?: LocalTime; question?: string | null };

export function save(label: string, path: string, fields: Record<string, string>, { localTime, question }: SaveOptions = {}): Step {
  return { kind: "save", label, path, fields, localTime: localTime ?? null, question: question ?? null };
}

export function toolSchemas(tools: Tool[]): ChatCompletionTool[] {
  return tools.map(({ name, description, properties, required }) => ({
    type: "function",
    function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
  }));
}

export function planCalls(tools: Tool[], calls: ToolCall[]): PlannedCall[] {
  return calls.map((call, index) => ({ callId: call.id, ...planCall(tools, call, calls.slice(0, index)) }));
}

function planCall(tools: Tool[], call: ToolCall, earlier: ToolCall[]): Planned {
  const tool = tools.find((candidate) => candidate.name === call.name);
  if (!tool) return problem(`There is no tool called ${call.name}.`);
  const isRepeat = earlier.some((other) => other.name === call.name);
  if (tool.oncePerTurn && isRepeat) return problem(`${call.name} already ran in this step. Call it again in the next one if it's still needed.`);
  const args = parseJson(call.arguments);
  const isObject = typeof args === "object" && args !== null && !Array.isArray(args);
  return isObject ? tool.plan(fieldsOf(args)) : problem("The arguments must be a JSON object.");
}

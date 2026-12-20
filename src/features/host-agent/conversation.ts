import { isRealDate } from "../host-home";
import { MESSAGE_MAX, type AgentRequest, type ToolCall, type Turn } from "./protocol";

type Fields = Record<string, unknown>;

export function fieldsOf(value: unknown): Fields {
  return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value)) : {};
}

function parseToolCall(value: unknown): ToolCall | null {
  const { id, name, arguments: args } = fieldsOf(value);
  const hasTypes = typeof id === "string" && typeof name === "string" && typeof args === "string";
  return hasTypes ? { id, name, arguments: args } : null;
}

function parseTurn(value: unknown): Turn | null {
  const { role, text, calls, callId } = fieldsOf(value);
  if (typeof text !== "string") return null;
  if (role === "user") return text.trim() !== "" && text.length <= MESSAGE_MAX ? { role, text } : null;
  if (role === "result") return typeof callId === "string" ? { role, callId, text } : null;
  if (role !== "assistant" || !Array.isArray(calls)) return null;
  const parsed = calls.flatMap((call) => parseToolCall(call) ?? []);
  return parsed.length === calls.length ? { role, text, calls: parsed } : null;
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function parseAgentRequest(body: string): AgentRequest | null {
  const { turns, today } = fieldsOf(parseJson(body));
  if (!Array.isArray(turns) || typeof today !== "string" || !isRealDate(today)) return null;
  const parsed = turns.flatMap((turn) => parseTurn(turn) ?? []);
  const last = parsed.at(-1);
  const isWaitingForReply = last !== undefined && last.role !== "assistant";
  return parsed.length === turns.length && isWaitingForReply ? { turns: parsed, today } : null;
}

export function repliesSinceHost(turns: Turn[]): number {
  const lastAsked = turns.map((turn) => turn.role).lastIndexOf("user");
  return turns.slice(lastAsked + 1).filter((turn) => turn.role === "assistant").length;
}

export function chatMessage(turn: Turn): ChatCompletionMessageParam {
  if (turn.role === "user") return { role: "user", content: turn.text };
  if (turn.role === "result") return { role: "tool", tool_call_id: turn.callId, content: turn.text };
  if (turn.calls.length === 0) return { role: "assistant", content: turn.text };
  const toolCalls = turn.calls.map(({ id, name, arguments: args }) => ({ id, type: "function" as const, function: { name, arguments: args } }));
  return { role: "assistant", content: turn.text, tool_calls: toolCalls };
}

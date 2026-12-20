import { chatMessage, fieldsOf } from "./conversation";
import type { AssistantTurn, ToolCall, Turn } from "./protocol";

const MODEL = "@cf/zai-org/glm-4.7-flash";
const REPLY_TIMEOUT_MS = 45_000;
const REPLY_MAX_TOKENS = 2000;
const TEMPERATURE = 0.2;

export type Question = { system: string; turns: Turn[]; tools: ChatCompletionTool[]; mayCallTools: boolean; mayReason: boolean };

// The model's next turn, or null when it failed, took too long or answered in a shape we can't use.
export async function askModel(env: Env, { system, turns, tools, mayCallTools, mayReason }: Question, timeoutMs = REPLY_TIMEOUT_MS): Promise<AssistantTurn | null> {
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    const timedOut = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error(`timed out after ${timeoutMs} ms`))));
    const reply = env.AI.run(
      MODEL,
      {
        messages: [{ role: "system", content: system }, ...turns.map(chatMessage)],
        tools,
        tool_choice: mayCallTools ? "auto" : "none",
        max_completion_tokens: REPLY_MAX_TOKENS,
        temperature: TEMPERATURE,
        chat_template_kwargs: { enable_thinking: mayReason },
      },
      { signal },
    );
    const turn = assistantTurn(await Promise.race([reply, timedOut]));
    if (!turn) throw new Error("the reply had no text and no tool calls");
    return turn;
  } catch (error) {
    console.error(`host assistant failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return null;
  }
}

function assistantTurn(output: unknown): AssistantTurn | null {
  const { choices } = fieldsOf(output);
  const message = fieldsOf(fieldsOf(Array.isArray(choices) ? choices[0] : null).message);
  const text = typeof message.content === "string" ? message.content.trim() : "";
  const asked = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const calls = asked.flatMap((call) => toolCall(call) ?? []);
  if (calls.length < asked.length) throw new Error("the reply had a tool call in a shape we can't read");
  return text === "" && calls.length === 0 ? null : { role: "assistant", text, calls };
}

function toolCall(value: unknown): ToolCall | null {
  const { id, function: called } = fieldsOf(value);
  const { name, arguments: args } = fieldsOf(called);
  if (typeof id !== "string" || typeof name !== "string" || args === undefined) return null;
  return { id, name, arguments: typeof args === "string" ? args : JSON.stringify(args) };
}

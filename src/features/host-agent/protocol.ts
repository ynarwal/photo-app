export const MESSAGE_MAX = 1000;
export const CONVERSATION_MAX = 12_000;

export type ToolCall = { id: string; name: string; arguments: string };

export type UserTurn = { role: "user"; text: string };
export type AssistantTurn = { role: "assistant"; text: string; calls: ToolCall[] };
export type ResultTurn = { role: "result"; callId: string; text: string };
export type Turn = UserTurn | AssistantTurn | ResultTurn;

export type AgentRequest = { turns: Turn[]; today: string };

// One thing the browser does for a tool call. Paths come from the server's fixed list of tools, never from the model.
export type Step =
  | { kind: "save"; label: string; path: string; fields: Record<string, string>; localTime: LocalTime | null; question: string | null }
  | { kind: "create"; label: string; path: string; fields: Record<string, string> }
  | { kind: "sheet"; label: string; sheetId: string }
  | { kind: "page"; label: string; path: string };

// A field the browser fills with the time in milliseconds, because only it knows the host's time zone.
export type LocalTime = { field: string; value: string };

export type PlannedCall = { callId: string; steps: Step[] } | { callId: string; problem: string };

export type AgentReply = { turn: AssistantTurn; planned: PlannedCall[] };

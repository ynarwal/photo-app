import { responseOutcome, type SendFailure } from "./_send-photo";

// "switched-off" means the server stopped taking direct uploads after the page loaded.
export type StartOutcome = { kind: "ready" } | { kind: "switched-off" } | SendFailure;

export function startOutcome(status: number, responseText: string): StartOutcome {
  if (status === 404) return { kind: "switched-off" };
  const outcome = responseOutcome(status, responseText);
  return outcome.kind === "saved" ? { kind: "ready" } : outcome;
}

export function sentPercent(sentBytes: number[], totalBytes: number): number {
  const sent = sentBytes.reduce((sum, bytes) => sum + bytes, 0);
  return Math.min(100, Math.round((sent / totalBytes) * 100));
}

export type WriteLink = { url: string; headers: Record<string, string> };
// No original link means the server wants the small copies now and the original later.
export type Links = { id: string; original?: WriteLink; thumb: WriteLink; display: WriteLink };

function parseLink(value: unknown): WriteLink {
  const isLink = typeof value === "object" && value !== null && "url" in value && "headers" in value;
  if (!isLink || typeof value.url !== "string" || typeof value.headers !== "object") throw new Error("The server sent no upload link.");
  return { url: value.url, headers: Object.fromEntries(Object.entries(value.headers ?? {}).map(([name, header]) => [name, String(header)])) };
}

export function parseLinks(text: string): Links {
  const { id, original, thumb, display } = JSON.parse(text);
  if (typeof id !== "string") throw new Error("The server sent no upload id.");
  const small = { id, thumb: parseLink(thumb), display: parseLink(display) };
  return original === undefined ? small : { ...small, original: parseLink(original) };
}

export function parseSaved(text: string): { id: string; pending: boolean; saveName: string; album?: string; awaitingOriginal?: true } {
  const { id, pending, saveName, album, awaitingOriginal } = JSON.parse(text);
  if (typeof id !== "string" || typeof saveName !== "string") throw new Error("The server didn’t say where the photo was saved.");
  return { id, pending: pending === true, saveName, ...(typeof album === "string" ? { album } : {}), ...(awaitingOriginal === true ? { awaitingOriginal } : {}) };
}

// A link to send the original straight to storage, or null when the photo already has its original.
export function parseOriginalLink(text: string): WriteLink | null {
  const answer: unknown = JSON.parse(text);
  const isComplete = typeof answer === "object" && answer !== null && "complete" in answer && answer.complete === true;
  return isComplete ? null : parseLink(answer);
}

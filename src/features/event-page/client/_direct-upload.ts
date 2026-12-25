import { responseOutcome, type SendFailure } from "./_send-photo";
import { serverWords } from "./_server-words";

// "switched-off" means the server stopped taking direct uploads after the page loaded. It says so in words; a link that stopped working answers with a page.
export type StartOutcome = { kind: "ready" } | { kind: "switched-off" } | SendFailure;

export function startOutcome(status: number, responseText: string): StartOutcome {
  const isSwitchedOff = status === 404 && serverWords(responseText) !== null;
  if (isSwitchedOff) return { kind: "switched-off" };
  const outcome = responseOutcome(status, responseText);
  return outcome.kind === "saved" ? { kind: "ready" } : outcome;
}

export function sentPercent(sentBytes: number[], totalBytes: number): number {
  const sent = sentBytes.reduce((sum, bytes) => sum + bytes, 0);
  return Math.min(100, Math.round((sent / totalBytes) * 100));
}

export type WriteLink = { url: string; headers: Record<string, string> };
export type Links = { id: string; original: WriteLink; thumb: WriteLink; display: WriteLink };

function parseLink(value: unknown): WriteLink {
  const isLink = typeof value === "object" && value !== null && "url" in value && "headers" in value;
  if (!isLink || typeof value.url !== "string" || typeof value.headers !== "object") throw new Error("The server sent no upload link.");
  return { url: value.url, headers: Object.fromEntries(Object.entries(value.headers ?? {}).map(([name, header]) => [name, String(header)])) };
}

export function parseLinks(text: string): Links {
  const { id, original, thumb, display } = JSON.parse(text);
  if (typeof id !== "string") throw new Error("The server sent no upload id.");
  return { id, original: parseLink(original), thumb: parseLink(thumb), display: parseLink(display) };
}

export function parseSaved(text: string): { id: string; pending: boolean; saveName: string; album?: string } {
  const { id, pending, saveName, album } = JSON.parse(text);
  if (typeof id !== "string" || typeof saveName !== "string") throw new Error("The server didn’t say where the photo was saved.");
  return { id, pending: pending === true, saveName, ...(typeof album === "string" ? { album } : {}) };
}

import type { LocalTime } from "../protocol";

const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

export type Outcome =
  | { state: "done" | "declined" | "offered" | "not-here" | "not-run"; label: string }
  | { state: "failed"; label: string; reason: string };

export type Saved = { state: "saved" } | { state: "signed-out" } | { state: "failed"; reason: string | null };

export type Answer = { ok: boolean; path: string; contentType: string; body: string };

// Read in the browser's time zone. A date with no time would be read as UTC, so it doesn't count.
export function localTimeMs(value: string): number | null {
  if (!LOCAL_TIME.test(value)) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

// The form to post, or null when its time can't be read.
export function formFields(fields: Record<string, string>, localTime: LocalTime | null): Record<string, string> | null {
  if (localTime === null) return fields;
  const ms = localTimeMs(localTime.value);
  return ms === null ? null : { ...fields, [localTime.field]: String(ms) };
}

// What a host route's answer means. Routes refuse in plain text; any other failure is a whole page, with nothing to quote.
export function readAnswer({ ok, path, contentType, body }: Answer): Saved {
  if (path === "/login") return { state: "signed-out" };
  if (ok) return { state: "saved" };
  const hasReason = contentType.startsWith("text/plain") && body !== "";
  return { state: "failed", reason: hasReason ? body : null };
}

function describe(outcome: Outcome): string {
  switch (outcome.state) {
    case "done":
      return `Done: ${outcome.label}.`;
    case "failed":
      return `Failed: ${outcome.label}. ${outcome.reason}`;
    case "declined":
      return `Failed: the host refused "${outcome.label}". It was not changed. Tell them it is still as it was.`;
    case "offered":
      return `Shown to the host as a button, for them to finish: ${outcome.label}.`;
    case "not-here":
      return `Not available for this event: ${outcome.label}.`;
    case "not-run":
      return `Not done yet: ${outcome.label}.`;
  }
}

export function resultText(outcomes: Outcome[]): string {
  return outcomes.map(describe).join("\n");
}

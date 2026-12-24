import type { ViewAnswer } from "../_view-answer";

export async function fetchView(url: URL, signal: AbortSignal): Promise<ViewAnswer> {
  const res = await fetch(url, { signal, cache: "no-store" }).catch(() => null);
  if (!res) return { kind: "no-answer" };
  if (!res.ok) return { kind: "refused" };
  const html = await res.text().catch(() => null);
  return html === null ? { kind: "no-answer" } : { kind: "loaded", html };
}

export function checkViewInputs(sort: string, by: string): void {
  for (const input of document.querySelectorAll<HTMLInputElement>("#view input")) {
    input.checked = input.value === (input.name === "sort" ? sort : by);
  }
}

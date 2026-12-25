export type HeldFiles<F> = { ids: string[]; files: F[] };

// Files fetched for a share the browser refused are kept only while the same photos stay selected.
export function heldFor<F>(held: HeldFiles<F> | null, ids: string[]): HeldFiles<F> | null {
  if (!held) return null;
  const isSameSelection = held.ids.length === ids.length && ids.every((id) => held.ids.includes(id));
  return isSameSelection ? held : null;
}

export function shareLabel(held: HeldFiles<unknown> | null): string {
  if (!held) return "Share";
  return held.files.length === 1 ? "Share 1 photo" : `Share ${held.files.length} photos`;
}

// Safari and Chrome refuse a share sheet once the tap that asked for it is a few seconds old, which fetching the photos can take.
export function afterShareFailed(error: unknown): "closed-by-guest" | "needs-new-tap" | "failed" {
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError") return "closed-by-guest";
  return name === "NotAllowedError" ? "needs-new-tap" : "failed";
}

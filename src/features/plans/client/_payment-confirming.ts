export const CHECK_EVERY_MS = 3000;
// Two minutes. Stripe's webhook nearly always lands within seconds.
export const MOST_CHECKS = 40;

export type AfterCheck = "reload" | "check-again" | "ask-to-reload";

// page is the page as the server sends it now, or null when it couldn't be fetched. The payment is confirmed once the waiting note is gone from it.
export function afterCheck(page: string | null, noteId: string, checksMade: number): AfterCheck {
  const isConfirmed = page !== null && !page.includes(`id="${noteId}"`);
  if (isConfirmed) return "reload";
  return checksMade >= MOST_CHECKS ? "ask-to-reload" : "check-again";
}

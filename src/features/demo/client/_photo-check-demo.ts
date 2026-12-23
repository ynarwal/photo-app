export type Decision = "approved" | "deleted";
export type Check = { statue: "none" | "waiting" | Decision; onScreen: "photo" | "statue" };
export type Step = { check: Check; news: string };

export const OPENING: Check = { statue: "none", onScreen: "photo" };

// An ordinary photo never stops at the host.
export function sendPhoto(check: Check, sender: string): Step {
  return { check: { ...check, onScreen: "photo" }, news: `${sender}’s photo is on the big screen.` };
}

// The statue always waits. If it was on the screen, the photo before it comes back.
export function sendStatue(sender: string): Step {
  return { check: { statue: "waiting", onScreen: "photo" }, news: `${sender}’s photo of a statue may show nudity, so it waits for you. Approve it or delete it.` };
}

export function decide(check: Check, decision: Decision): Step {
  if (decision === "approved") return { check: { statue: "approved", onScreen: "statue" }, news: "Approved. The statue is on the big screen." };
  return { check: { ...check, statue: "deleted" }, news: "Deleted. The room won’t see the statue." };
}

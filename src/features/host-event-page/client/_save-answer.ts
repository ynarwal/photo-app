export type SaveAnswer = { isSaved: true } | { isSaved: false; message: string };
type Answer = { path: string; status: number; contentType: string; body: string };

const LONGEST_REASON = 200;

export const TRY_AGAIN = "Couldn’t save. Try again.";
export const NO_SIGNAL = "Couldn’t save. Check your signal and try again.";

// A save ends on one of the event's host pages. A host who was signed out ends on the sign-in page instead, which also answers 200.
export function readSaveAnswer({ path, status, contentType, body }: Answer): SaveAnswer {
  if (path.startsWith("/login")) return { isSaved: false, message: "You’re signed out. Sign in again to save." };
  if (status === 200 && path.startsWith("/host/events/")) return { isSaved: true };
  const isReason = contentType.startsWith("text/plain") && body !== "" && body.length <= LONGEST_REASON;
  return { isSaved: false, message: isReason ? body : TRY_AGAIN };
}

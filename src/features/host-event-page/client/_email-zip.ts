export type Answer = { path: string; status: number; contentType: string; body: string };
export type SendResult = { isSent: boolean; message: string };

export const SENT = "Link sent to your email.";
const LONGEST_REASON = 200;

// The route ends on one of the event's host pages. A host who was signed out ends on the sign-in page instead, which also answers 200.
export function readSendAnswer(answer: Answer | null): SendResult {
  if (answer === null) return { isSent: false, message: "We couldn’t send the email. Check your signal and try again." };
  const { path, status, contentType, body } = answer;
  if (path.startsWith("/login")) return { isSent: false, message: "You’re signed out. Sign in again to get the link." };
  if (status === 200 && path.startsWith("/host/events/")) return { isSent: true, message: SENT };
  const isReason = contentType.startsWith("text/plain") && body !== "" && body.length <= LONGEST_REASON;
  return { isSent: false, message: isReason ? body : "We couldn’t send the email. Please try again." };
}

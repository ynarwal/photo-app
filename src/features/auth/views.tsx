import { escapeHtml, safeHtml, type SafeHtml } from "../../core/html";
import { createEventPage, NEW_EVENT, type SignInRefusal } from "./create-event-page";
import { renderSignInPage } from "./sign-in-page";

export const AFTER_SIGN_IN = "/host";

function nextField(next: string): SafeHtml {
  if (next === AFTER_SIGN_IN) return safeHtml``;
  return safeHtml`<input type="hidden" name="next" value="${escapeHtml(next)}">`;
}

export function signInPage(next: string, emailToCorrect = "", refusal: SignInRefusal | null = null): Promise<Response> {
  if (next === NEW_EVENT) return createEventPage(emailToCorrect, refusal);
  const typed = emailToCorrect ? safeHtml` value="${escapeHtml(emailToCorrect)}"` : safeHtml``;
  const focus = emailToCorrect || refusal ? safeHtml` autofocus` : safeHtml``;
  const invalid = refusal?.status === 400 ? safeHtml` aria-invalid="true"` : safeHtml``;
  const described = refusal ? safeHtml` aria-describedby="email-error"` : safeHtml``;
  const error = refusal ? safeHtml`<p id="email-error" class="field-error" role="alert">${escapeHtml(refusal.message)}</p>` : safeHtml``;
  const heading = next === AFTER_SIGN_IN ? "Sign in to your photos" : "Sign in";
  const content = safeHtml`<form method="post" action="/login">${nextField(next)}
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="email"${typed}${focus}${invalid}${described}></label>
${error}<button type="submit">Email me a sign-in link</button>
</form>`;
  return renderSignInPage({ step: "asking", title: "Sign in", heading, lead: signInLead(next), content, status: refusal?.status ?? 200 });
}

function signInLead(next: string): string {
  if (next === AFTER_SIGN_IN) return "We’ll email you a link to manage your events. No password.";
  if (next.endsWith("/upgrade")) return "Sign in to upgrade your event. We’ll email you a link.";
  if (next.startsWith("/host/packs?")) return "Sign in to buy your event pack. We’ll email you a link, and keep what you picked.";
  if (next.endsWith("/packs")) return "Sign in to see your event packs. We’ll email you a link.";
  return "Sign in to open your event. We’ll email you a link.";
}

export function linkExpiredPage(next: string): Promise<Response> {
  const signIn = next === AFTER_SIGN_IN ? "/login" : `/login?next=${encodeURIComponent(next)}`;
  return renderSignInPage({
    step: "stopped",
    title: "Link expired",
    lead: "This link is invalid, expired or already used. A link works once, for 15 minutes.",
    content: safeHtml`<p><a href="${escapeHtml(signIn)}">Send me a new link</a></p>`,
    status: 400,
  });
}

export function confirmSignInPage(token: string, next: string): Promise<Response> {
  const content = safeHtml`<form method="post" action="/login/verify"><input type="hidden" name="token" value="${escapeHtml(token)}">${nextField(next)}
<button type="submit">Sign in</button>
</form>`;
  return renderSignInPage({ step: "finishing", title: "Sign in", lead: "Tap the button to finish signing in on this device.", content });
}

export type CheckEmailNotice = { about: "code" | "sending"; message: string; status: 200 | SignInRefusal["status"] };

export function checkEmailPage(email: string, next: string, notice: CheckEmailNotice | null = null): Promise<Response> {
  const codeError = notice?.about === "code" ? notice.message : "";
  const sending = notice?.about === "sending" ? notice : null;
  const invalid = codeError ? safeHtml` aria-invalid="true" aria-describedby="code-error"` : safeHtml``;
  const error = codeError ? safeHtml`<p id="code-error" class="field-error" role="alert">${escapeHtml(codeError)}</p>` : safeHtml``;
  const content = safeHtml`<p class="sent-to">${escapeHtml(email)}</p>
<form method="post" action="/login/code"><input type="hidden" name="email" value="${escapeHtml(email)}">${nextField(next)}
<label>Or type the 6-digit code from the email <input type="text" name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code" required${invalid}></label>
${error}<button type="submit">Sign in with code</button>
</form>
<p class="sent-help">It can take a minute to arrive, so check your spam folder too. The link and the code last 15 minutes.</p>
${sendingNotice(sending)}<form method="post" action="/login"><input type="hidden" name="email" value="${escapeHtml(email)}">${nextField(next)}
<button type="submit" name="again" value="1" class="secondary">Send it again</button>
<button type="submit" name="correct" value="1" class="secondary">Use a different email</button>
</form>`;
  return renderSignInPage({ step: "sent", title: "Check your email", lead: "We sent a sign-in link to this address.", content, status: notice?.status ?? 200 });
}

function sendingNotice(sending: CheckEmailNotice | null): SafeHtml {
  if (sending === null) return safeHtml``;
  if (sending.status === 200) return safeHtml`<p class="sent-note" role="status">${escapeHtml(sending.message)}</p>`;
  return safeHtml`<p class="field-error" role="alert">${escapeHtml(sending.message)}</p>`;
}

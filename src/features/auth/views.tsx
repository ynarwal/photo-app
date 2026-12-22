import { renderHostAuthPage } from "../../core/layout";
import { clientScriptUrl } from "../../core/client-scripts";
import { escapeHtml, safeHtml, type SafeHtml } from "../../core/html";

export const AFTER_SIGN_IN = "/host";
const NEW_EVENT = "/host/new";

function nextField(next: string): SafeHtml {
  if (next === AFTER_SIGN_IN) return safeHtml``;
  return safeHtml`<input type="hidden" name="next" value="${escapeHtml(next)}">`;
}

export function signInPage(next: string): Promise<Response> {
  return renderHostAuthPage(next === NEW_EVENT ? "Create your event" : "Sign in", signInLead(next), safeHtml`<form method="post" action="/login">${nextField(next)}
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="off"></label>
<button type="submit">Email me a sign-in link</button>
</form>`);
}

function signInLead(next: string): string {
  if (next === NEW_EVENT) return "Type your email and we’ll send you a link to carry on. There’s no password to make up.";
  if (next === AFTER_SIGN_IN) return "We’ll email you a link to manage your events.";
  if (next.endsWith("/upgrade")) return "Sign in to upgrade your event. We’ll email you a link.";
  if (next.endsWith("/packs")) return "Sign in to see your event packs. We’ll email you a link.";
  return "Sign in to open your event. We’ll email you a link.";
}

export function signInMessage(title: string, lead: string, retryLabel: string, status = 200): Promise<Response> {
  return renderHostAuthPage(title, lead, safeHtml`<p><a href="/login">${escapeHtml(retryLabel)}</a></p>`, status);
}

export function linkExpiredPage(): Promise<Response> {
  return signInMessage("Link expired", "This link is invalid, expired or already used.", "Try again", 400);
}

export function confirmSignInPage(token: string, next: string): Promise<Response> {
  return renderHostAuthPage("Sign in", "Tap the button to finish signing in on this device.", safeHtml`<form method="post" action="/login/verify"><input type="hidden" name="token" value="${escapeHtml(token)}">${nextField(next)}
<button type="submit">Sign in</button>
</form>`);
}

export function checkEmailPage(email: string, next: string, codeError = ""): Promise<Response> {
  const invalid = codeError ? safeHtml` aria-invalid="true" aria-describedby="code-error"` : safeHtml``;
  const error = codeError ? safeHtml`<p id="code-error" class="field-error" role="alert">${escapeHtml(codeError)}</p>` : safeHtml``;
  const form = safeHtml`<form method="post" action="/login/code"><input type="hidden" name="email" value="${escapeHtml(email)}">${nextField(next)}
<label>Or type the 6-digit code from the email <input type="text" name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code" required${invalid}></label>
${error}<button type="submit">Sign in with code</button>
</form>
<p><a href="/login">Use a different email</a></p>`;
  return renderHostAuthPage("Check your email", "We sent you a sign-in link.", form, codeError ? 400 : 200);
}

const COPY_CODE_CSS = safeHtml`<style>
#login-code { margin: var(--space-lg) 0 0; color: var(--fg); font: 600 40px/1.2 var(--font); letter-spacing: 0.12em; font-variant-numeric: tabular-nums; user-select: all; }
#copy-code { width: 100%; min-height: 52px; margin: var(--space-md) 0 0; font: 600 17px/1 var(--font); }
#copy-status { margin: var(--space-md) 0 0; }
</style>`;

// The code is in the link's fragment, which browsers never send, so only the page's script can read it.
export function copyCodePage(): Promise<Response> {
  const content = safeHtml`${COPY_CODE_CSS}<p id="login-code" hidden></p>
<button type="button" id="copy-code" hidden>Copy code</button>
<p id="copy-status" role="status">There’s no code in this link. Open it again from the email.</p>
<script type="module" src="${escapeHtml(clientScriptUrl("copy-code"))}"></script>`;
  return renderHostAuthPage("Your sign-in code", "Paste it where you asked to sign in.", content);
}

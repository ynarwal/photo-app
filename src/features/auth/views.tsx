import { renderHostAuthPage } from "../../core/layout";
import { escapeHtml, safeHtml } from "../../core/html";

export const AFTER_SIGN_IN = "/host";

export function signInPage(next: string): Promise<Response> {
  const hasReturnPage = next !== AFTER_SIGN_IN;
  const nextField = hasReturnPage ? safeHtml`<input type="hidden" name="next" value="${escapeHtml(next)}">` : safeHtml``;
  return renderHostAuthPage("Sign in", signInLead(next), safeHtml`<form method="post" action="/login">${nextField}
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="off"></label>
<button type="submit">Email me a sign-in link</button>
</form>`);
}

function signInLead(next: string): string {
  if (next === AFTER_SIGN_IN) return "We’ll email you a link to manage your events.";
  if (next.endsWith("/upgrade")) return "Sign in to upgrade your event. We’ll email you a link.";
  if (next.endsWith("/packs")) return "Sign in to see your event packs. We’ll email you a link.";
  return "Sign in to open your event. We’ll email you a link.";
}

export function signInMessage(title: string, lead: string, retryLabel: string, status = 200): Promise<Response> {
  return renderHostAuthPage(title, lead, safeHtml`<p><a href="/login">${escapeHtml(retryLabel)}</a></p>`, status);
}

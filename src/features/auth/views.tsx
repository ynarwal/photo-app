import { renderHostAuthPage } from "../../core/layout";
import { escapeHtml, safeHtml } from "../../core/html";

export const AFTER_SIGN_IN = "/host";

export function signInPage(next: string): Promise<Response> {
  const isUpgrade = next !== AFTER_SIGN_IN;
  const lead = isUpgrade ? "Sign in to upgrade your event. We’ll email you a link." : "We’ll email you a link to manage your events.";
  const nextField = isUpgrade ? safeHtml`<input type="hidden" name="next" value="${escapeHtml(next)}">` : safeHtml``;
  return renderHostAuthPage("Sign in", lead, safeHtml`<form method="post" action="/login">${nextField}
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="off"></label>
<button type="submit">Email me a sign-in link</button>
</form>`);
}

export function signInMessage(title: string, lead: string, retryLabel: string, status = 200): Promise<Response> {
  return renderHostAuthPage(title, lead, safeHtml`<p><a href="/login">${escapeHtml(retryLabel)}</a></p>`, status);
}

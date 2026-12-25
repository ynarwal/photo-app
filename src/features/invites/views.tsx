import type { OwnedEvent } from "../../core/host-session";
import { HOST_PAGE_TRANSITION, iconLinks, VIEWPORT_META, escapeHtml, html, wordmark } from "../../core/html";
import { stylesheetLink } from "../../pages/stylesheet";
import { guestIcon, themeStyle } from "../../core/layout";
import type { SiteTheme } from "../../core/theme";

export const INVITES_CSS = `
.invited { list-style: none; margin: var(--space-md) 0 0; padding: 0; }
.invited li { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 6px 0; border-top: 1px solid var(--hairline); }
.invited span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
dialog.sheet .invited form { flex: none; margin: 0; }
dialog.sheet .invited button { width: auto; min-height: 44px; margin: 0; font-size: 14px; }
`;

// On a company event the page wears its theme and names its app where ours would be.
export function emailPage(title: string, lead: string, siteTheme: SiteTheme | null = null, askAgainPath: string | null = null, status = 200): Response {
  const theme = siteTheme?.theme ?? null;
  const look = siteTheme ? themeStyle(siteTheme) : "";
  const name = theme ? `<span class="wordmark">${escapeHtml(theme.appName)}</span>` : wordmark();
  const askAgain = askAgainPath === null ? "" : `<form action="${escapeHtml(askAgainPath)}"><button type="submit" class="secondary">Use a different email</button></form>`;
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8">${VIEWPORT_META}<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>${iconLinks(guestIcon(siteTheme))}${HOST_PAGE_TRANSITION}${stylesheetLink()}${look}</head>
<body class="host auth">
<header class="appbar"><h1>${escapeHtml(title)}</h1>${name}</header>
<main>
<p>${escapeHtml(lead)}</p>
${askAgain}
</main>
</body>
</html>`, status);
}

export function InviteSection({ event, invited }: { event: OwnedEvent; invited: string[] }) {
  return (
    <>
      <form method="post" action={`/host/events/${event.id}/invites`} class="invite-add">
        <label>
          Invite a guest <input type="email" name="email" autocapitalize="off" required autocomplete="off" />
        </label>
        <button type="submit">
          Send invitation
        </button>
      </form>
      {invited.length ? (
        <ul class="invited">
          {invited.map((email) => (
            <li>
              <span>{email}</span>
              <form method="post" action={`/host/events/${event.id}/invites/resend`}>
                <input type="hidden" name="email" value={email} />
                <button type="submit" class="secondary" aria-label={`Resend the invitation to ${email}`}>
                  Resend
                </button>
              </form>
              <form method="post" action={`/host/events/${event.id}/invites/remove`}>
                <input type="hidden" name="email" value={email} />
                <button type="submit" class="danger" aria-label={`Remove ${email}`}>
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

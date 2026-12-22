import { clientScriptUrl } from "../../core/client-scripts";
import { renderHostAuthPage, SheetHeader } from "../../core/layout";
import { escapeHtml, formatEventDate, safeHtml, type SafeHtml } from "../../core/html";
import { PASSKEY_SIGN_IN } from "../../core/passkey-sign-in";

export type HostPasskey = { credentialId: string; device: string; createdAt: number };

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
</form>${PASSKEY_SIGN_IN}`);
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

export const PASSKEYS_CSS = `
body.host .passkeys-open { display: flex; align-items: center; width: fit-content; min-height: 44px; margin: calc(-1 * var(--space-md)) 0 var(--space-sm); padding: 0; border: 0; background: none; color: var(--fg); font: 600 14px/1.3 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.passkey-list { margin: var(--space-md) 0 0; padding: 0; list-style: none; }
.passkey-list li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); min-height: 56px; border-top: 1px solid var(--hairline); }
.passkey-list strong, .passkey-list small { display: block; }
.passkey-list strong { font: 600 15px/1.3 var(--font); }
.passkey-list small { color: var(--faint); font: 400 13px/1.45 var(--font); }
`;

// Hidden until the script knows this browser has passkeys, unless there is already one to remove.
export function PasskeysButton({ passkeys }: { passkeys: HostPasskey[] }) {
  return (
    <button type="button" id="passkeys-open" class="passkeys-open" data-sheet="passkeys-sheet" hidden={passkeys.length === 0}>
      Passkeys
    </button>
  );
}

export function PasskeysSheets({ passkeys }: { passkeys: HostPasskey[] }) {
  return (
    <>
      <dialog id="passkeys-sheet" class="sheet" aria-labelledby="passkeys-title" data-never-on={REDIRECT_DOMAIN}>
        <SheetHeader>
          <h2 id="passkeys-title">Passkeys</h2>
        </SheetHeader>
        <p class="note">Sign in with your face, fingerprint or screen lock, with no email to open. The email link keeps working too.</p>
        {passkeys.length > 0 ? (
          <ul class="passkey-list">
            {passkeys.map((passkey) => (
              <PasskeyRow passkey={passkey} />
            ))}
          </ul>
        ) : null}
        <p id="passkey-error" class="error" role="alert" hidden></p>
        <button type="button" id="passkey-add" hidden>
          Add a passkey
        </button>
      </dialog>
      <dialog id="passkey-remove-sheet" class="sheet" aria-labelledby="passkey-remove-title">
        <SheetHeader>
          <h2 id="passkey-remove-title">Remove this passkey?</h2>
        </SheetHeader>
        <p class="note">It will stop signing you in here. Delete it from your phone, computer or password manager too, so it isn’t offered again.</p>
        <form method="post" action="/host/passkeys/remove">
          <input type="hidden" name="passkey" />
          <button type="submit" class="danger">
            Remove passkey
          </button>
          <button type="button" class="secondary cancel">
            Cancel
          </button>
        </form>
      </dialog>
      <script type="module" src={clientScriptUrl("passkeys")} />
    </>
  );
}

function PasskeyRow({ passkey }: { passkey: HostPasskey }) {
  const added = formatEventDate(new Date(passkey.createdAt).toISOString().slice(0, 10));
  return (
    <li>
      <span>
        <strong>{passkey.device}</strong>
        <small>Added {added}</small>
      </span>
      <button type="button" class="text" data-sheet="passkey-remove-sheet" data-passkey={passkey.credentialId} aria-label={`Remove the passkey added on ${passkey.device}, ${added}`}>
        Remove
      </button>
    </li>
  );
}

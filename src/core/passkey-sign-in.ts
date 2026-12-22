import { clientScriptUrl } from "./client-scripts";
import { escapeHtml, safeHtml } from "./safe-html";

// Hidden until the script knows this browser has passkeys. A passkey made on the old address would not work on the current one, so that address never offers them.
export const PASSKEY_SIGN_IN = safeHtml`<form class="passkey-sign-in" data-never-on="${escapeHtml(REDIRECT_DOMAIN)}" hidden>
<button type="submit" class="secondary">Sign in with a passkey</button>
<p class="field-error" role="alert" hidden></p>
</form>
<script type="module" src="${escapeHtml(clientScriptUrl("passkey-sign-in"))}"></script>`;

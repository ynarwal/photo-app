import { escapeHtml, safeHtml, trusted } from "./html";

const SWITCH_VIEW = trusted(`const field = this.parentElement.querySelector("input");
const isShown = field.type === "text";
field.type = isShown ? "password" : "text";
this.textContent = isShown ? "Show" : "Hide";
this.setAttribute("aria-label", isShown ? "Show password" : "Hide password");
field.focus();`);

// The host tells everyone this password, so seeing it while typing matters more than hiding it.
export const SHOW_PASSWORD_BUTTON = safeHtml`<button type="button" class="show-password" aria-label="Show password" onclick="${escapeHtml(SWITCH_VIEW)}">Show</button>`;

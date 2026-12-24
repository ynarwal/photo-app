import { escapeHtml, safeHtml, trusted } from "./html";

const SWITCH_VIEW = trusted(`const field = this.parentElement.querySelector("input");
const isShown = field.type === "text";
field.type = isShown ? "password" : "text";
this.firstChild.data = isShown ? "Show" : "Hide";
field.focus();`);

// The host tells everyone this password, so seeing it while typing matters more than hiding it.
export const SHOW_PASSWORD_BUTTON = safeHtml`<button type="button" class="show-password" onclick="${escapeHtml(SWITCH_VIEW)}">Show<span> password</span></button>`;

import { clientScriptUrl } from "../core/client-scripts";
import { trusted } from "../core/html";

export const CREATE_SIGN_IN = "/login?next=/host/new";
// A sign-in pop-up for pages with a link to /login. Without JavaScript the link still goes there.
export const SIGNIN_SHEET = `<dialog id="signin-sheet" class="sheet" aria-labelledby="signin-title">
<div class="sheet-header"><h2 id="signin-title">Sign in</h2><button type="button" id="signin-close" class="text">Close</button></div>
<div id="signin-form-view">
<p class="hint">We’ll email you a link to sign in. No password, no newsletter.</p>
<form id="signin-form" method="post" action="/login">
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="email"></label>
<input type="hidden" name="next">
<p id="signin-error" class="error" role="alert" hidden></p>
<button type="submit">Email me a sign-in link</button>
</form>
</div>
<div id="signin-sent-view" hidden>
<h2>Check your email</h2>
<p class="hint" style="overflow-wrap:anywhere">We sent a link to <strong id="signin-sent-email"></strong></p>
<form id="signin-code-form">
<label>Or type the 6-digit code from the email <input type="text" name="code" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="one-time-code" required></label>
<p id="signin-code-error" class="error" role="alert" hidden></p>
<button type="submit">Sign in with code</button>
</form>
<p id="signin-resend-error" class="error" role="alert" hidden></p>
<button type="button" id="signin-resend" class="secondary" disabled>Send again</button>
<button type="button" id="signin-again" class="secondary">Use a different email</button>
</div>
</dialog>`;

export const SIGNIN_SCRIPT = `<script>${trusted(`
(() => {
const sheet = document.getElementById("signin-sheet");
const form = document.getElementById("signin-form");
const error = document.getElementById("signin-error");
const emailInput = form.querySelector("input");
const nextInput = form.querySelector('input[name="next"]');
const formView = document.getElementById("signin-form-view");
const sentView = document.getElementById("signin-sent-view");
const resend = document.getElementById("signin-resend");
const resendError = document.getElementById("signin-resend-error");
const RESEND_SECONDS = 30;
let countdown = null;
function startCountdown() {
  clearInterval(countdown);
  let left = RESEND_SECONDS;
  resend.disabled = true;
  resend.textContent = "Send again in " + left + "s";
  countdown = setInterval(() => {
    left -= 1;
    if (left > 0) {
      resend.textContent = "Send again in " + left + "s";
      return;
    }
    clearInterval(countdown);
    resend.textContent = "Send again";
    resend.disabled = false;
  }, 1000);
}
async function whileDisabled(button, work) {
  button.disabled = true;
  try {
    return await work();
  } finally {
    button.disabled = false;
  }
}
async function requestLink() {
  try {
    const response = await fetch("/login", { method: "POST", body: new FormData(form), headers: { accept: "application/json" } });
    return await response.json();
  } catch {
    return { ok: false, message: "We couldn’t send the email. Please try again." };
  }
}
function showForm() {
  clearInterval(countdown);
  resendError.hidden = true;
  error.hidden = true;
  sentView.hidden = true;
  formView.hidden = false;
}
addEventListener("click", (e) => {
  const link = e.target.closest('a[href="/login"], a[href^="/login?"]');
  if (!link) return;
  e.preventDefault();
  nextInput.value = new URL(link.href).searchParams.get("next") ?? "";
  document.getElementById("signin-title").textContent = nextInput.value === "/host/new" ? "Create your event" : "Sign in";
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  showForm();
  sheet.showModal();
}, true);
document.getElementById("signin-close").addEventListener("click", () => sheet.close());
document.getElementById("signin-again").addEventListener("click", () => {
  showForm();
  form.querySelector("input").focus();
});
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  error.hidden = true;
  emailInput.removeAttribute("aria-invalid");
  const reply = await whileDisabled(form.querySelector("button"), requestLink);
  if (!reply.ok) {
    error.textContent = reply.message;
    error.hidden = false;
    emailInput.setAttribute("aria-invalid", "true");
    emailInput.setAttribute("aria-describedby", "signin-error");
    emailInput.focus();
    return;
  }
  document.getElementById("signin-sent-email").textContent = emailInput.value;
  formView.hidden = true;
  sentView.hidden = false;
  startCountdown();
});
const codeForm = document.getElementById("signin-code-form");
const codeError = document.getElementById("signin-code-error");
const codeInput = codeForm.querySelector("input");
codeForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  codeError.hidden = true;
  codeInput.removeAttribute("aria-invalid");
  const body = new FormData(codeForm);
  body.set("email", emailInput.value);
  body.set("next", nextInput.value);
  const reply = await whileDisabled(codeForm.querySelector("button"), async () => {
    try {
      return await (await fetch("/login/code", { method: "POST", body })).json();
    } catch {
      return { ok: false, message: "We couldn’t check the code. Please try again." };
    }
  });
  if (reply.ok) {
    codeForm.querySelector("button").disabled = true;
    location.href = reply.next;
    return;
  }
  codeError.textContent = reply.message;
  codeError.hidden = false;
  codeInput.setAttribute("aria-invalid", "true");
  codeInput.setAttribute("aria-describedby", "signin-code-error");
  codeInput.focus();
});
resend.addEventListener("click", async () => {
  resend.disabled = true;
  resendError.hidden = true;
  const reply = await requestLink();
  if (!reply.ok) {
    resendError.textContent = reply.message;
    resendError.hidden = false;
    resend.disabled = false;
    return;
  }
  startCountdown();
});
})();
`)}</script><script type="module" src="${clientScriptUrl("sheet-keyboard")}"></script>`;

// A sign-in pop-up for pages with a link to /login. Without JavaScript the link still goes there.
export const SIGNIN_SHEET = `<dialog id="signin-sheet" class="sheet" aria-labelledby="signin-title">
<div class="sheet-header"><h2 id="signin-title">Sign in</h2><button type="button" id="signin-close" class="text">Close</button></div>
<div id="signin-form-view">
<p class="hint">We'll email you a link to manage your events.</p>
<form id="signin-form" method="post" action="/login">
<label>Email <input type="email" name="email" required autocomplete="email"></label>
<p id="signin-error" class="error" role="alert" hidden></p>
<button type="submit">Email me a sign-in link</button>
</form>
</div>
<div id="signin-sent-view" hidden>
<h2>Check your email</h2>
<p class="hint">We sent you a sign-in link.</p>
<button type="button" id="signin-again" class="secondary">Use a different email</button>
</div>
</dialog>`;

export const SIGNIN_SCRIPT = `<script>
(() => {
const sheet = document.getElementById("signin-sheet");
const form = document.getElementById("signin-form");
const error = document.getElementById("signin-error");
const formView = document.getElementById("signin-form-view");
const sentView = document.getElementById("signin-sent-view");
function showForm() {
  error.hidden = true;
  sentView.hidden = true;
  formView.hidden = false;
}
addEventListener("click", (e) => {
  const link = e.target.closest('a[href="/login"]');
  if (!link) return;
  e.preventDefault();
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
  let reply;
  try {
    const response = await fetch("/login", { method: "POST", body: new FormData(form), headers: { accept: "application/json" } });
    reply = await response.json();
  } catch {
    reply = { ok: false, message: "We couldn't send the email. Please try again." };
  }
  if (!reply.ok) {
    error.textContent = reply.message;
    error.hidden = false;
    return;
  }
  formView.hidden = true;
  sentView.hidden = false;
});
})();
</script>`;

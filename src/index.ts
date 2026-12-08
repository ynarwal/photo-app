import qrcode from "qrcode-generator";

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Photos</title>
</head>
<body>
<h1>Photos</h1>
<p>Share photos from your wedding, trip or party in one place. Coming soon.</p>
</body>
</html>`;

const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
const SESSION_TTL_S = 30 * 24 * 60 * 60;
const SESSION_COOKIE = "session";
const FROM_ADDRESS = "photos@ynarwal.com";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

const SHARE_ORIGIN = "https://photos.ynarwal.com";
const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

export function newShareToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

function qrSvg(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
}

type EventRow = { name: string; event_date: string; share_token: string };

const GUEST_COOKIE = "guest_name";
const GUEST_NAME_MAX = 100;
const GUEST_COOKIE_TTL_S = 365 * 24 * 60 * 60;
const EVENT_PATH_PATTERN = /^\/e\/([^/]+)(\/name)?$/;

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
}

function guestName(request: Request): string | null {
  const raw = getCookie(request, GUEST_COOKIE);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return null;
  }
}

async function findEvent(token: string, env: Env): Promise<EventRow | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  return env.DB.prepare("SELECT name, event_date, share_token FROM events WHERE share_token = ?")
    .bind(token)
    .first<EventRow>();
}

function eventHead(title: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title></head>`;
}

function nameForm(event: EventRow, value: string, error: string, button: string): string {
  return `<form method="post" action="/e/${event.share_token}/name">
${error ? `<p role="alert">${escapeHtml(error)}</p>` : ""}
<label>Your name <input type="text" name="name" value="${escapeHtml(value)}" maxlength="${GUEST_NAME_MAX}" required autocomplete="name"></label>
<button type="submit">${button}</button>
</form>`;
}

function namePrompt(event: EventRow, value = "", error = "", status = 200): Response {
  return html(`${eventHead(event.name)}
<body>
<h1>${escapeHtml(event.name)}</h1>
${nameForm(event, value, error, "Continue")}
</body>
</html>`, status);
}

function eventPage(event: EventRow, name: string): Response {
  return html(`${eventHead(event.name)}
<body>
<h1>${escapeHtml(event.name)}</h1>
<p>${escapeHtml(event.event_date)}</p>
<p>Hi, ${escapeHtml(name)}.</p>
<details><summary>Change your name</summary>
${nameForm(event, name, "", "Save")}
</details>
</body>
</html>`);
}

async function guestEvent(request: Request, env: Env, token: string, isNameSubmit: boolean): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  if (!isNameSubmit) {
    const name = guestName(request);
    return name ? eventPage(event, name) : namePrompt(event);
  }
  const name = String((await request.formData()).get("name") ?? "").trim();
  if (!name) return namePrompt(event, "", "Please enter your name.", 400);
  if (name.length > GUEST_NAME_MAX) {
    return namePrompt(event, name, `Your name must be ${GUEST_NAME_MAX} characters or fewer.`, 400);
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: `/e/${event.share_token}`,
      "set-cookie": `${GUEST_COOKIE}=${encodeURIComponent(name)}; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax`,
    },
  });
}

function eventCard(event: EventRow): string {
  const link = `${SHARE_ORIGIN}/e/${event.share_token}`;
  return `<section class="event">
<h2>${escapeHtml(event.name)}</h2>
<p>${escapeHtml(event.event_date)}</p>
<p><input type="text" readonly value="${link}" size="50"> <button type="button" class="copy" data-link="${link}">Copy link</button></p>
<div class="qr">${qrSvg(link)}</div>
</section>`;
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

function getCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}

function sessionCookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

async function sessionEmail(request: Request, env: Env): Promise<string | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare("SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await hashToken(token), Date.now())
    .first<{ email: string }>();
  return row?.email ?? null;
}

function loginPage(): Response {
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in</title></head>
<body>
<h1>Sign in</h1>
<form method="post" action="/login">
<label>Email <input type="email" name="email" required autocomplete="email"></label>
<button type="submit">Email me a sign-in link</button>
</form>
</body>
</html>`);
}

async function sendLoginEmail(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    return html("<!DOCTYPE html><title>Sign in</title><p>Please enter a valid email address.</p>", 400);
  }

  const token = randomToken();
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hashToken(token), email, Date.now() + LOGIN_TOKEN_TTL_MS)
    .run();

  const link = `${new URL(request.url).origin}/login/verify?token=${token}`;
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: email,
      subject: "Your sign-in link",
      text: `Open this link to sign in. It works once and expires in 15 minutes.\n\n${link}`,
    }),
  });
  if (!sent.ok) {
    return html("<!DOCTYPE html><title>Sign in</title><p>We couldn't send the email. Please try again.</p>", 502);
  }
  return html("<!DOCTYPE html><title>Check your email</title><h1>Check your email</h1><p>We sent you a sign-in link.</p>");
}

async function verifyLogin(request: Request, env: Env): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
  )
    .bind(Date.now(), await hashToken(token), Date.now())
    .first<{ email: string }>();
  if (!row) {
    return html('<!DOCTYPE html><title>Link expired</title><p>This link is invalid, expired or already used. <a href="/login">Try again</a>.</p>', 400);
  }

  const session = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hashToken(session), row.email, Date.now() + SESSION_TTL_S * 1000)
    .run();
  return new Response(null, {
    status: 302,
    headers: { location: "/host", "set-cookie": sessionCookie(session, SESSION_TTL_S) },
  });
}

const EVENT_NAME_MAX = 200;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(text: string): boolean {
  if (!DATE_PATTERN.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

async function createEvent(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  const values = { name, date };
  if (!name) return hostPage(email, env, "Please enter an event name.", values, 400);
  if (name.length > EVENT_NAME_MAX) {
    return hostPage(email, env, `The event name must be ${EVENT_NAME_MAX} characters or fewer.`, values, 400);
  }
  if (!date) return hostPage(email, env, "Please choose the event date.", values, 400);
  if (!isRealDate(date)) return hostPage(email, env, "Please enter a valid event date.", values, 400);

  await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(email, name, date, newShareToken(), Date.now())
    .run();
  return new Response(null, { status: 303, headers: { location: "/host" } });
}

async function hostPage(
  email: string,
  env: Env,
  error = "",
  values = { name: "", date: "" },
  status = 200,
): Promise<Response> {
  const events = await env.DB.prepare(
    "SELECT name, event_date, share_token FROM events WHERE host_email = ? ORDER BY created_at DESC, id DESC",
  )
    .bind(email)
    .all<EventRow>();
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Host</title>
<style>
.qr svg { width: 240px; height: 240px; }
@media print {
  body > *:not(.events) { display: none; }
  .event { break-inside: avoid; page-break-after: always; }
  .event input, .event button { display: none; }
  .qr svg { width: 15cm; height: 15cm; }
}
</style></head>
<body>
<p>Signed in as ${escapeHtml(email)}</p>
<form method="post" action="/host">
${error ? `<p role="alert">${escapeHtml(error)}</p>` : ""}
<label>Event name <input type="text" name="name" value="${escapeHtml(values.name)}" maxlength="${EVENT_NAME_MAX}" required></label>
<label>Date <input type="date" name="date" value="${escapeHtml(values.date)}" required></label>
<button type="submit">Create event</button>
</form>
<div class="events">${events.results.map(eventCard).join("\n")}</div>
<script>
document.querySelectorAll(".copy").forEach((button) => {
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(button.dataset.link);
    button.textContent = "Copied";
  });
});
</script>
<form method="post" action="/logout"><button type="submit">Sign out</button></form>
</body>
</html>`, status);
}

async function logout(request: Request, env: Env): Promise<Response> {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hashToken(token)).run();
  }
  return new Response(null, {
    status: 302,
    headers: { location: "/login", "set-cookie": sessionCookie("", 0) },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    if (route === "GET /health") return Response.json({ status: "ok" });
    if (route === "GET /login") return loginPage();
    if (route === "POST /login") return sendLoginEmail(request, env);
    if (route === "GET /login/verify") return verifyLogin(request, env);
    if (route === "GET /host") {
      const email = await sessionEmail(request, env);
      if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
      return hostPage(email, env);
    }
    if (route === "POST /host") return createEvent(request, env);
    if (route === "POST /logout") return logout(request, env);
    const match = EVENT_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (match) {
      const isNameSubmit = match[2] !== undefined;
      if (request.method === (isNameSubmit ? "POST" : "GET")) {
        return guestEvent(request, env, match[1]!, isNameSubmit);
      }
    }
    return html(PAGE);
  },
} satisfies ExportedHandler<Env>;

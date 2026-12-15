import { emailBody } from "./core/email";
import { renderHostAuthPage } from "./core/layout";
import { escapeHtml, safeHtml } from "./core/html";
import { toHex, getCookie } from "./core/event";
import { SESSION_COOKIE, SESSION_TTL_S, hashToken, sessionCookie } from "./core/host-session";

const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000;
const LOGIN_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const LOGIN_LIMIT_PER_EMAIL = 5;
const LOGIN_LIMIT_PER_IP = 20;
const LOGIN_CODE_MAX_ATTEMPTS = 5;
export const FROM_ADDRESS = "photos@ynarwal.com";
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function randomToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

const AFTER_SIGN_IN = "/host";
const UPGRADE_LINK = /^\/host\/events\/\d+\/upgrade$/;

// Only a host page path is allowed back, so the sign-in link can't send anyone to another site.
function returnPath(value: unknown): string {
  const isAllowed = typeof value === "string" && UPGRADE_LINK.test(value);
  return isAllowed ? value : AFTER_SIGN_IN;
}

export function loginPage(request: Request): Promise<Response> {
  const next = returnPath(new URL(request.url).searchParams.get("next"));
  const isUpgrade = next !== AFTER_SIGN_IN;
  const lead = isUpgrade ? "Sign in to upgrade your event. We’ll email you a link." : "We’ll email you a link to manage your events.";
  const nextField = isUpgrade ? safeHtml`<input type="hidden" name="next" value="${escapeHtml(next)}">` : safeHtml``;
  return renderHostAuthPage("Sign in", lead, safeHtml`<form method="post" action="/login">${nextField}
<label>Email <input type="email" name="email" autocapitalize="off" required autocomplete="off"></label>
<button type="submit">Email me a sign-in link</button>
</form>`);
}

export async function sendLoginEmail(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const isPopup = request.headers.get("accept")?.includes("application/json") ?? false;
  const popupReply = (status: number, message: string) => Response.json({ ok: status === 200, message }, { status });
  if (!EMAIL_PATTERN.test(email)) {
    if (isPopup) return popupReply(400, "Please enter a valid email address.");
    return renderHostAuthPage("Sign in", "Please enter a valid email address.", safeHtml`<p><a href="/login">Try again</a></p>`, 400);
  }

  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const ipRecent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND attempted_at > ?")
    .bind(ip, now - LOGIN_LIMIT_WINDOW_MS)
    .first<{ n: number }>();
  // Tokens have no created_at; it is expires_at minus the token lifetime.
  const emailRecent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND expires_at > ?")
    .bind(email, now - LOGIN_LIMIT_WINDOW_MS + LOGIN_TOKEN_TTL_MS)
    .first<{ n: number }>();
  const isOverLimit = ipRecent!.n >= LOGIN_LIMIT_PER_IP || emailRecent!.n >= LOGIN_LIMIT_PER_EMAIL;
  if (isOverLimit) {
    const message = "Too many sign-in emails requested. Please wait an hour and try again.";
    if (isPopup) return popupReply(429, message);
    return renderHostAuthPage("Sign in", message, safeHtml`<p><a href="/login">Try again later</a></p>`, 429);
  }
  await env.DB.prepare("INSERT INTO login_attempts (ip, attempted_at) VALUES (?, ?)").bind(ip, now).run();

  const token = randomToken();
  const code = String(new DataView(crypto.getRandomValues(new Uint8Array(4)).buffer).getUint32(0) % 1_000_000).padStart(6, "0");
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, expires_at, code) VALUES (?, ?, ?, ?)")
    .bind(await hashToken(token), email, Date.now() + LOGIN_TOKEN_TTL_MS, code)
    .run();

  const next = returnPath(form.get("next"));
  const nextParam = next === AFTER_SIGN_IN ? "" : `&next=${encodeURIComponent(next)}`;
  const link = `${new URL(request.url).origin}/login/verify?token=${token}${nextParam}`;
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: email,
      subject: "Your sign-in link",
      ...emailBody({
        preheader: "Your sign-in link, valid for 15 minutes",
        paragraphs: ["Open this link to sign in. It works once and expires in 15 minutes.", "If you didn’t ask for this, you can ignore this email."],
        button: { label: "Sign in", url: link },
        code: { intro: "Or type this code where you asked for the link:", digits: code },
      }),
    }),
  });
  if (!sent.ok) {
    if (isPopup) return popupReply(502, "We couldn’t send the email. Please try again.");
    return renderHostAuthPage("Sign in", "We couldn’t send the email. Please try again.", safeHtml`<p><a href="/login">Try again</a></p>`, 502);
  }
  if (isPopup) return popupReply(200, "We sent you a sign-in link.");
  return renderHostAuthPage("Check your email", "We sent you a sign-in link.", safeHtml`<p><a href="/login">Use a different email</a></p>`);
}

export async function verifyLogin(request: Request, env: Env): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const token = query.get("token") ?? "";
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
  )
    .bind(Date.now(), await hashToken(token), Date.now())
    .first<{ email: string }>();
  if (!row) {
    return renderHostAuthPage("Link expired", "This link is invalid, expired or already used.", safeHtml`<p><a href="/login">Try again</a></p>`, 400);
  }

  const session = await createSession(env, row.email);
  return new Response(null, {
    status: 302,
    headers: { location: returnPath(query.get("next")), "set-cookie": sessionCookie(session, SESSION_TTL_S) },
  });
}

async function createSession(env: Env, email: string): Promise<string> {
  const session = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hashToken(session), email, Date.now() + SESSION_TTL_S * 1000)
    .run();
  return session;
}

export async function verifyCode(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  const now = Date.now();
  const row = await env.DB.prepare(
    "UPDATE login_tokens SET used_at = ? WHERE email = ? AND code = ? AND used_at IS NULL AND expires_at > ? AND code_attempts < ? RETURNING email",
  )
    .bind(now, email, code, now, LOGIN_CODE_MAX_ATTEMPTS)
    .first<{ email: string }>();
  if (!row) {
    await env.DB.prepare("UPDATE login_tokens SET code_attempts = code_attempts + 1 WHERE email = ? AND used_at IS NULL AND expires_at > ?")
      .bind(email, now)
      .run();
    return Response.json({ ok: false, message: "That code didn’t work. Check it, or ask for a new one." }, { status: 400 });
  }

  const session = await createSession(env, row.email);
  return Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie(session, SESSION_TTL_S) } });
}

export async function logout(request: Request, env: Env): Promise<Response> {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hashToken(token)).run();
  }
  return new Response(null, {
    status: 302,
    headers: { location: "/login", "set-cookie": sessionCookie("", 0) },
  });
}

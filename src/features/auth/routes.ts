import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { emailBody, EMAIL_PATTERN, fromName, sendEmail } from "../../core/email";
import { APP_NAME } from "../../core/html";
import { getCookie, randomToken } from "../../core/event";
import { hashToken, SESSION_COOKIE, SESSION_TTL_S, sessionCookie, sessionEmail } from "../../core/host-session";
import { createSession, deleteSession, isLoginTokenUsable, isOverSignInLimit, LOGIN_TOKEN_TTL_MS, saveLoginToken, useLoginCode, useLoginToken } from "./queries";
import type { SignInRefusal } from "./create-event-page";
import { AFTER_SIGN_IN, checkEmailPage, confirmSignInPage, linkExpiredPage, signInPage } from "./views";

const INVALID_EMAIL = "Please enter a valid email address.";
const BROWSER_COOKIE = "sign_in_browser";
const BROWSER_COOKIE_VALUE = /^[0-9a-f]{64}$/;
const RETURN_PAGE = /^\/(admin(\/sites\/\d+)?|host\/(new|packs(\?events=\d{1,2}&tier=guests_\d{1,3})?|events\/\d+(\/upgrade|\/cards)?))$/;

export const routes = new Hono<AppEnv>();

routes.get("/login", (c) => signInOrContinue(c.req.raw, c.env));
routes.post("/login", (c) => sendLoginEmail(c.req.raw, c.env));
routes.get("/login/verify", (c) => confirmLogin(c.req.raw, c.env));
routes.post("/login/verify", (c) => verifyLogin(c.req.raw, c.env));
routes.post("/login/code", (c) => verifyCode(c.req.raw, c.env));
routes.post("/logout", (c) => logout(c.req.raw, c.env));

// Only a host or admin page path is allowed back, so the sign-in link can't send anyone to another site.
function returnPath(value: unknown): string {
  const isAllowed = typeof value === "string" && RETURN_PAGE.test(value);
  return isAllowed ? value : AFTER_SIGN_IN;
}

// The code in a sign-in email only works in the browser that asked for it. Asking again keeps the same value, so an earlier email's code still works.
function signInBrowser(request: Request): string {
  const known = getCookie(request, BROWSER_COOKIE) ?? "";
  return BROWSER_COOKIE_VALUE.test(known) ? known : randomToken();
}

function browserCookie(value: string): string {
  return `${BROWSER_COOKIE}=${value}; Path=/login; Max-Age=${LOGIN_TOKEN_TTL_MS / 1000}; HttpOnly; Secure; SameSite=Lax`;
}

type SignInForm = { email: string; code: string; token: string; next: string; isCorrecting: boolean; isAskingAgain: boolean };

async function parseSignInForm(request: Request): Promise<SignInForm> {
  const form = await request.formData().catch(() => new FormData());
  const text = (name: string) => String(form.get(name) ?? "");
  return {
    email: text("email").trim().toLowerCase(),
    code: text("code").replace(/\s/g, ""),
    token: text("token"),
    next: returnPath(form.get("next")),
    isCorrecting: form.has("correct"),
    isAskingAgain: form.has("again"),
  };
}

async function signInOrContinue(request: Request, env: Env): Promise<Response> {
  const next = returnPath(new URL(request.url).searchParams.get("next"));
  if (await sessionEmail(request, env)) return Response.redirect(new URL(next, request.url).href, 302);
  return signInPage(next);
}

async function sendLoginEmail(request: Request, env: Env): Promise<Response> {
  const { email, next, isCorrecting, isAskingAgain } = await parseSignInForm(request);
  if (isCorrecting) return signInPage(next, email);
  const isPopup = request.headers.get("accept")?.includes("application/json") ?? false;
  const refuse = (status: SignInRefusal["status"], message: string) => {
    if (isPopup) return Response.json({ ok: false, message }, { status });
    if (isAskingAgain) return checkEmailPage(email, next, { about: "sending", message, status });
    return signInPage(next, email, { message, status });
  };
  if (!EMAIL_PATTERN.test(email)) {
    if (isPopup) return refuse(400, INVALID_EMAIL);
    return signInPage(next, email, { message: INVALID_EMAIL, status: 400 });
  }

  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (await isOverSignInLimit(env, ip, email, now)) return refuse(429, "Too many sign-in emails requested. Please wait an hour and try again.");

  const token = randomToken();
  const code = String(new DataView(crypto.getRandomValues(new Uint8Array(4)).buffer).getUint32(0) % 1_000_000).padStart(6, "0");
  const browser = signInBrowser(request);
  await saveLoginToken(env, ip, token, email, code, await hashToken(browser), now);

  const nextParam = next === AFTER_SIGN_IN ? "" : `&next=${encodeURIComponent(next)}`;
  const { origin } = new URL(request.url);
  const link = `${origin}/login/verify?token=${token}${nextParam}`;
  const sent = await sendEmail(env, "sign-in", {
    to: email,
    subject: `Your ${APP_NAME} sign-in code`,
    ...emailBody({
      preheader: "Your sign-in code, valid for 15 minutes",
      paragraphs: ["Type this code where you asked to sign in, or use the button. It works once and expires in 15 minutes.", "If you didn’t ask for this, you can ignore this email."],
      button: { label: "Sign in", url: link },
      code: { intro: "Your sign-in code:", digits: code },
    }),
    from: fromName(APP_NAME),
  });
  if (!sent) return refuse(502, "We couldn’t send the email. Please try again.");

  const reply = isPopup
    ? Response.json({ ok: true, message: "We sent you a sign-in link." })
    : await checkEmailPage(email, next, isAskingAgain ? { about: "sending", message: "We sent it again.", status: 200 } : null);
  reply.headers.append("set-cookie", browserCookie(browser));
  return reply;
}

// Mail scanners open the links in an email, so opening this one must not use it up.
async function confirmLogin(request: Request, env: Env): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const token = query.get("token") ?? "";
  const next = returnPath(query.get("next"));
  if (!(await isLoginTokenUsable(env, token))) return linkExpiredPage(next);
  return confirmSignInPage(token, next);
}

async function verifyLogin(request: Request, env: Env): Promise<Response> {
  const { token, next } = await parseSignInForm(request);
  const email = await useLoginToken(env, token);
  if (!email) return linkExpiredPage(next);

  const session = await createSession(env, email);
  return new Response(null, {
    status: 302,
    headers: { location: next, "set-cookie": sessionCookie(session, SESSION_TTL_S) },
  });
}

async function verifyCode(request: Request, env: Env): Promise<Response> {
  const { email, code, next } = await parseSignInForm(request);
  const isPage = request.headers.get("accept")?.includes("text/html") ?? false;
  const refuse = (status: SignInRefusal["status"], message: string) => {
    if (isPage && !EMAIL_PATTERN.test(email)) return signInPage(next, "", { message: INVALID_EMAIL, status: 400 });
    if (isPage) return checkEmailPage(email, next, { about: "code", message, status });
    return Response.json({ ok: false, message }, { status });
  };

  const browser = getCookie(request, BROWSER_COOKIE);
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const check = await useLoginCode(env, ip, email, code, browser === null ? null : await hashToken(browser));
  if (check.outcome === "limited") return refuse(429, "Too many wrong codes. Wait 15 minutes, or use the link in the email.");
  if (check.outcome === "wrong") return refuse(400, "That code didn’t work. Check it, or ask for a new one.");

  const session = await createSession(env, check.email);
  const cookie = sessionCookie(session, SESSION_TTL_S);
  if (isPage) return new Response(null, { status: 303, headers: { location: next, "set-cookie": cookie } });
  return Response.json({ ok: true, next }, { headers: { "set-cookie": cookie } });
}

async function logout(request: Request, env: Env): Promise<Response> {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) await deleteSession(env, token);
  return new Response(null, {
    status: 302,
    headers: { location: "/login", "set-cookie": sessionCookie("", 0) },
  });
}

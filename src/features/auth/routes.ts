import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { emailBody, EMAIL_PATTERN, sendEmail } from "../../core/email";
import { getCookie, randomToken } from "../../core/event";
import { SESSION_COOKIE, SESSION_TTL_S, sessionCookie, sessionEmail } from "../../core/host-session";
import { createSession, deleteSession, isOverSignInLimit, recordSignInAttempt, saveLoginToken, useLoginCode, useLoginToken } from "./queries";
import { AFTER_SIGN_IN, checkEmailPage, copyCodePage, signInMessage, signInPage } from "./views";

const RETURN_PAGE = /^\/host\/(new|packs|events\/\d+(\/upgrade|\/cards)?)$/;

export const routes = new Hono<AppEnv>();

routes.get("/login", (c) => signInOrContinue(c.req.raw, c.env));
routes.post("/login", (c) => sendLoginEmail(c.req.raw, c.env));
routes.get("/login/verify", (c) => verifyLogin(c.req.raw, c.env));
routes.post("/login/code", (c) => verifyCode(c.req.raw, c.env));
routes.get("/login/copy", () => copyCodePage());
routes.post("/logout", (c) => logout(c.req.raw, c.env));

// Only a host page path is allowed back, so the sign-in link can't send anyone to another site.
function returnPath(value: unknown): string {
  const isAllowed = typeof value === "string" && RETURN_PAGE.test(value);
  return isAllowed ? value : AFTER_SIGN_IN;
}

async function signInOrContinue(request: Request, env: Env): Promise<Response> {
  const next = returnPath(new URL(request.url).searchParams.get("next"));
  if (await sessionEmail(request, env)) return Response.redirect(new URL(next, request.url).href, 302);
  return signInPage(next);
}

async function sendLoginEmail(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const isPopup = request.headers.get("accept")?.includes("application/json") ?? false;
  const popupReply = (status: number, message: string) => Response.json({ ok: status === 200, message }, { status });
  if (!EMAIL_PATTERN.test(email)) {
    if (isPopup) return popupReply(400, "Please enter a valid email address.");
    return signInMessage("Sign in", "Please enter a valid email address.", "Try again", 400);
  }

  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (await isOverSignInLimit(env, ip, email, now)) {
    const message = "Too many sign-in emails requested. Please wait an hour and try again.";
    if (isPopup) return popupReply(429, message);
    return signInMessage("Sign in", message, "Try again later", 429);
  }
  await recordSignInAttempt(env, ip, now);

  const token = randomToken();
  const code = String(new DataView(crypto.getRandomValues(new Uint8Array(4)).buffer).getUint32(0) % 1_000_000).padStart(6, "0");
  await saveLoginToken(env, token, email, code);

  const next = returnPath(form.get("next"));
  const nextParam = next === AFTER_SIGN_IN ? "" : `&next=${encodeURIComponent(next)}`;
  const { origin } = new URL(request.url);
  const link = `${origin}/login/verify?token=${token}${nextParam}`;
  const sent = await sendEmail(env, "sign-in", {
    to: email,
    subject: "Your sign-in link",
    ...emailBody({
      preheader: "Your sign-in link, valid for 15 minutes",
      paragraphs: ["Type this code where you asked to sign in, or use the button. It works once and expires in 15 minutes.", "If you didn’t ask for this, you can ignore this email."],
      button: { label: "Sign in", url: link },
      code: { intro: "Your sign-in code:", digits: code, copyUrl: `${origin}/login/copy#${code}` },
    }),
  });
  if (!sent) {
    if (isPopup) return popupReply(502, "We couldn’t send the email. Please try again.");
    return signInMessage("Sign in", "We couldn’t send the email. Please try again.", "Try again", 502);
  }
  if (isPopup) return popupReply(200, "We sent you a sign-in link.");
  return checkEmailPage(email, next);
}

async function verifyLogin(request: Request, env: Env): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const email = await useLoginToken(env, query.get("token") ?? "");
  if (!email) return signInMessage("Link expired", "This link is invalid, expired or already used.", "Try again", 400);

  const session = await createSession(env, email);
  return new Response(null, {
    status: 302,
    headers: { location: returnPath(query.get("next")), "set-cookie": sessionCookie(session, SESSION_TTL_S) },
  });
}

async function verifyCode(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  const isPage = request.headers.get("accept")?.includes("text/html") ?? false;
  const next = returnPath(form.get("next"));
  const verifiedEmail = await useLoginCode(env, email, code);
  if (!verifiedEmail) {
    const message = "That code didn’t work. Check it, or ask for a new one.";
    if (isPage) return checkEmailPage(email, next, message);
    return Response.json({ ok: false, message }, { status: 400 });
  }

  const session = await createSession(env, verifiedEmail);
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

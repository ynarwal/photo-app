import type { Context } from "hono";
import type { AppEnv } from "../../core/feature";
import { toBase64Url } from "../../core/bytes";
import { SESSION_TTL_S, sessionCookie, sessionEmail } from "../../core/host-session";
import { APP_NAME, notFound } from "../../core/html";
import { deviceName, isSignedBy, parseAssertion, parseAttestation, relyingParty, verifyAttestation } from "./passkey";
import type { AddOptions, SignInOptions } from "./protocol";
import { createSession, findPasskey, findPasskeys, findUserHandle, isOverChallengeLimit, removePasskey, saveChallenge, savePasskey, takeAddChallenge, takeSignInChallenge } from "./queries";

type AppContext = Context<AppEnv>;

const RANDOM_BYTES = 32;
const SIGN_IN_FAILED = "That passkey didn’t work here. Sign in with your email instead.";
const ADD_FAILED = "We couldn’t add the passkey. Please try again.";
const SIGNED_OUT = "You’re signed out. Sign in again to add a passkey.";
const TOO_MANY = "Too many tries. Please wait five minutes and try again.";

const refuse = (status: 400 | 401 | 429, message: string) => Response.json({ ok: false, message }, { status });
const randomText = () => toBase64Url(crypto.getRandomValues(new Uint8Array(RANDOM_BYTES)));
const readJson = (c: AppContext): Promise<unknown> => c.req.json().catch(() => null);
const requestIp = (c: AppContext) => c.req.header("cf-connecting-ip") ?? "unknown";

export async function signInOptions(c: AppContext): Promise<Response> {
  const party = relyingParty(c.req.raw);
  if (!party) return notFound();
  const ip = requestIp(c);
  if (await isOverChallengeLimit(c.env, ip)) return refuse(429, TOO_MANY);
  const challenge = randomText();
  await saveChallenge(c.env, ip, { purpose: "sign-in", challenge });
  const options: SignInOptions = { challenge, rpId: party.id };
  return Response.json(options);
}

export async function signInWithPasskey(c: AppContext, returnPath: (next: unknown) => string): Promise<Response> {
  const party = relyingParty(c.req.raw);
  if (!party) return notFound();
  const body = await readJson(c);
  const assertion = parseAssertion(body, party);
  if (!assertion || !(await takeSignInChallenge(c.env, assertion.challenge))) return refuse(400, SIGN_IN_FAILED);
  const passkey = await findPasskey(c.env, assertion.credentialId, party.id);
  if (!passkey || !(await isSignedBy(passkey, assertion, party))) return refuse(400, SIGN_IN_FAILED);

  const session = await createSession(c.env, passkey.email);
  const next = returnPath(typeof body === "object" && body !== null && "next" in body ? body.next : null);
  return Response.json({ ok: true, next }, { headers: { "set-cookie": sessionCookie(session, SESSION_TTL_S) } });
}

export async function addOptions(c: AppContext): Promise<Response> {
  const party = relyingParty(c.req.raw);
  if (!party) return notFound();
  const email = await sessionEmail(c.req.raw, c.env);
  if (!email) return refuse(401, SIGNED_OUT);
  const ip = requestIp(c);
  if (await isOverChallengeLimit(c.env, ip)) return refuse(429, TOO_MANY);
  const [passkeys, savedHandle] = await Promise.all([findPasskeys(c.env, email), findUserHandle(c.env, email, party.id)]);
  const challenge = randomText();
  const userHandle = savedHandle ?? randomText();
  await saveChallenge(c.env, ip, { purpose: "add", challenge, email, userHandle });
  const options: AddOptions = { challenge, rpId: party.id, siteName: APP_NAME, email, userHandle, existing: passkeys.map((passkey) => passkey.credentialId) };
  return Response.json(options);
}

export async function addPasskey(c: AppContext): Promise<Response> {
  const party = relyingParty(c.req.raw);
  if (!party) return notFound();
  const email = await sessionEmail(c.req.raw, c.env);
  if (!email) return refuse(401, SIGNED_OUT);
  const attestation = parseAttestation(await readJson(c), party);
  const userHandle = attestation && (await takeAddChallenge(c.env, attestation.challenge, email));
  if (!attestation || !userHandle) return refuse(400, ADD_FAILED);
  const passkey = await verifyAttestation(attestation, party);
  if (!passkey) return refuse(400, ADD_FAILED);
  const device = deviceName(c.req.header("user-agent") ?? "");
  const isSaved = await savePasskey(c.env, passkey, { email, rpId: party.id, userHandle, device });
  return isSaved ? Response.json({ ok: true }) : refuse(400, ADD_FAILED);
}

export async function removeHostPasskey(c: AppContext): Promise<Response> {
  const email = await sessionEmail(c.req.raw, c.env);
  if (!email) return Response.redirect(new URL("/login", c.req.url).href, 302);
  const form = await c.req.raw.formData();
  await removePasskey(c.env, String(form.get("passkey") ?? ""), email);
  return new Response(null, { status: 303, headers: { location: "/host" } });
}

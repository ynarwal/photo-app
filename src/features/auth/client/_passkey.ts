import { fromBase64Url } from "../../../core/bytes";
import type { AddOptions, SignInOptions } from "../protocol";

const CEREMONY_MS = 5 * 60 * 1000;
const ES256 = -7;
const RS256 = -257;

// The dialog's own word for "the person closed it" or "it timed out".
const CLOSED = "NotAllowedError";
const ALREADY_ADDED = "InvalidStateError";

function textIn(answer: unknown, name: string): string {
  const value: unknown = typeof answer === "object" && answer !== null ? Reflect.get(answer, name) : undefined;
  if (typeof value !== "string") throw new Error(`The answer has no "${name}"`);
  return value;
}

export function parseSignInOptions(answer: unknown): SignInOptions {
  return { challenge: textIn(answer, "challenge"), rpId: textIn(answer, "rpId") };
}

export function parseAddOptions(answer: unknown): AddOptions {
  const existing: unknown = typeof answer === "object" && answer !== null && "existing" in answer ? answer.existing : null;
  if (!Array.isArray(existing)) throw new Error('The answer has no "existing"');
  return {
    ...parseSignInOptions(answer),
    siteName: textIn(answer, "siteName"),
    email: textIn(answer, "email"),
    userHandle: textIn(answer, "userHandle"),
    existing: existing.map(String),
  };
}

export function parseNext(answer: unknown): string {
  return textIn(answer, "next");
}

export function signInRequest({ challenge, rpId }: SignInOptions) {
  return { challenge: fromBase64Url(challenge), rpId, userVerification: "required" as const, timeout: CEREMONY_MS };
}

export function addRequest({ challenge, rpId, email, userHandle, existing, siteName }: AddOptions) {
  return {
    challenge: fromBase64Url(challenge),
    rp: { id: rpId, name: siteName },
    user: { id: fromBase64Url(userHandle), name: email, displayName: email },
    pubKeyCredParams: [
      { type: "public-key" as const, alg: ES256 },
      { type: "public-key" as const, alg: RS256 },
    ],
    excludeCredentials: existing.map((id) => ({ type: "public-key" as const, id: fromBase64Url(id) })),
    authenticatorSelection: { residentKey: "required" as const, requireResidentKey: true, userVerification: "required" as const },
    attestation: "none" as const,
    timeout: CEREMONY_MS,
  };
}

export function algorithmName(code: number): "ES256" | "RS256" | null {
  if (code === ES256) return "ES256";
  return code === RS256 ? "RS256" : null;
}

export function failureMessage(errorName: string, fallback: string): string | null {
  if (errorName === CLOSED) return null;
  return errorName === ALREADY_ADDED ? "This device already has a passkey for your account." : fallback;
}

export function refusalMessage(answer: unknown): string | null {
  const isRefusal = typeof answer === "object" && answer !== null && "ok" in answer && answer.ok === false && "message" in answer;
  return isRefusal ? String(answer.message) : null;
}

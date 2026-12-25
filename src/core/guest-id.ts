import { GUEST_COOKIE_TTL_S, guestIdCookie, readGuestIdCookie, toHex } from "./event";
import { readGuestIdSecret } from "./guest-id/queries";

let known: { secret: string; key: Promise<CryptoKey> } | null = null;

// Called with the key whenever an event is loaded, so signing rarely needs a query of its own.
export function rememberGuestIdSecret(secret: string): void {
  if (known?.secret === secret) return;
  const key = crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  known = { secret, key };
}

async function signingKey(env: Env): Promise<CryptoKey> {
  if (!known) rememberGuestIdSecret(await readGuestIdSecret(env));
  if (!known) throw new Error("No key to sign guest ids with");
  return known.key;
}

// Signed with the event's share token, so an id is good only under the link it was given for.
function signed(token: string, id: string): Uint8Array {
  return new TextEncoder().encode(`${token}:${id}`);
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/.test(hex)) return null;
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

// The guest's id only when the server signed it for this event, so a script can't make up new guests by inventing ids.
export async function signedGuestId(request: Request, env: Env, event: { share_token: string }): Promise<string | null> {
  const cookie = readGuestIdCookie(request, event.share_token);
  const signature = cookie?.signature ? fromHex(cookie.signature) : null;
  if (!cookie || !signature) return null;
  const isSigned = await crypto.subtle.verify("HMAC", await signingKey(env), signature, signed(event.share_token, cookie.id));
  return isSigned ? cookie.id : null;
}

export async function guestIdSetCookie(env: Env, event: { share_token: string }, id: string): Promise<string> {
  const token = event.share_token;
  const signature = toHex(new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(env), signed(token, id))));
  return `${guestIdCookie(token)}=${id}.${signature}; Path=/e/${token}; Max-Age=${GUEST_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
}

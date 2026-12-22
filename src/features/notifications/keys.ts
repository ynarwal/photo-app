import { fromBase64Url, join, toBase64Url } from "../../core/bytes";

export const P256 = { name: "ECDH", namedCurve: "P-256" };
const UNCOMPRESSED_POINT = 4;

export type PushKey = { publicKey: string; signingKey: CryptoKey };

function parsePrivateKey(secret: string): { x: string; y: string; d: string } {
  const key: unknown = JSON.parse(secret);
  const hasFields = typeof key === "object" && key !== null && "x" in key && "y" in key && "d" in key;
  const { x, y, d } = hasFields ? key : {};
  if (typeof x !== "string" || typeof y !== "string" || typeof d !== "string") throw new Error("VAPID_PRIVATE_KEY is not a private P-256 key in JWK form");
  return { x, y, d };
}

// Null when the secret isn't set, which leaves notifications off for the whole site.
export async function readPushKey(env: Env): Promise<PushKey | null> {
  if (!env.VAPID_PRIVATE_KEY) return null;
  const { x, y, d } = parsePrivateKey(env.VAPID_PRIVATE_KEY);
  const signingKey = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x, y, d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return { publicKey: toBase64Url(join(Uint8Array.of(UNCOMPRESSED_POINT), fromBase64Url(x), fromBase64Url(y))), signingKey };
}

export function importBrowserKey(p256dh: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", fromBase64Url(p256dh), P256, false, []);
}

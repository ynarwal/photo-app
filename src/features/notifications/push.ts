import { fromBase64Url, join, toBase64Url } from "../../core/bytes";
import { P256, importBrowserKey, type PushKey } from "./keys";
import type { Subscription } from "./subscription";

// Web Push with Web Crypto: RFC 8291 encrypts the message for one browser, and RFC 8292 signs the request as ours.
const RECORD_SIZE = 4096;
const KEEP_FOR_S = 24 * 60 * 60;
const SIGNATURE_LASTS_S = 12 * 60 * 60;
const SEND_TIMEOUT_MS = 10_000;
const LAST_RECORD = 2;

const utf8 = (text: string) => new TextEncoder().encode(text);

// No icon means ours, and null means none, for a company whose guests see no sign of us.
export type PushMessage = { title: string; body: string; url: string; tag: string; icon?: string | null };
export type PushResult = "sent" | "gone" | "failed";

async function hkdf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

async function exportPublicKey(key: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  const raw = await crypto.subtle.exportKey("raw", key);
  if (!(raw instanceof ArrayBuffer)) throw new Error("A raw key was not exported as bytes");
  return new Uint8Array(raw);
}

async function newKeyPair(): Promise<CryptoKeyPair> {
  const keys = await crypto.subtle.generateKey(P256, true, ["deriveBits"]);
  if (!("privateKey" in keys)) throw new Error("An ECDH key was not made as a pair");
  return keys;
}

export async function encrypt(text: string, { p256dh, auth }: Subscription, serverKeys: CryptoKeyPair, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const browserKey = await importBrowserKey(p256dh);
  // The Workers types name this field `$public`, but the runtime reads `public`.
  const agreement = { name: "ECDH", public: browserKey };
  const shared = new Uint8Array(await crypto.subtle.deriveBits(agreement, serverKeys.privateKey, 256));
  const serverPublic = await exportPublicKey(serverKeys.publicKey);
  const secret = await hkdf(shared, fromBase64Url(auth), join(utf8("WebPush: info\0"), fromBase64Url(p256dh), serverPublic), 32);
  const contentKey = await hkdf(secret, salt, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(secret, salt, utf8("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, join(utf8(text), Uint8Array.of(LAST_RECORD)));
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);
  return join(salt, recordSize, Uint8Array.of(serverPublic.length), serverPublic, new Uint8Array(sealed));
}

async function authorization(endpoint: string, { publicKey, signingKey }: PushKey, now: number): Promise<string> {
  const header = { typ: "JWT", alg: "ES256" };
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + SIGNATURE_LASTS_S, sub: `mailto:${EMAIL_FROM}` };
  const unsigned = [header, claims].map((part) => toBase64Url(utf8(JSON.stringify(part)))).join(".");
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, utf8(unsigned));
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${publicKey}`;
}

// "gone" means the browser dropped the subscription, so it should be deleted.
export async function sendPush(key: PushKey, subscription: Subscription, message: PushMessage): Promise<PushResult> {
  const { endpoint } = subscription;
  const service = new URL(endpoint).hostname;
  try {
    const serverKeys = await newKeyPair();
    const body = await encrypt(JSON.stringify(message), subscription, serverKeys, crypto.getRandomValues(new Uint8Array(16)));
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: await authorization(endpoint, key, Date.now()), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(KEEP_FOR_S) },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (res.ok) return "sent";
    if (res.status === 404 || res.status === 410) return "gone";
    console.error(`push to ${service} failed: ${res.status}`);
  } catch (error) {
    console.error(`push to ${service} failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return "failed";
}

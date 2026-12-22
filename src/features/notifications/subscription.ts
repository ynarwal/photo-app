import { fromBase64Url } from "../../core/bytes";
import { importBrowserKey } from "./keys";

// The browser names the address we send to, so only the browser makers' own push services are accepted.
const PUSH_ORIGINS = ["https://fcm.googleapis.com", "https://updates.push.services.mozilla.com", "https://web.push.apple.com"];
const MICROSOFT_PUSH_SUFFIX = ".notify.windows.com";
const ENDPOINT_MAX_LENGTH = 2048;
const AUTH_BYTES = 16;

declare const PARSED: unique symbol;

export type Endpoint = string & { readonly [PARSED]: true };
export type Subscription = { endpoint: string; p256dh: string; auth: string };
export type NewSubscription = Subscription & { endpoint: Endpoint };

function isEndpoint(value: string): value is Endpoint {
  if (value.length > ENDPOINT_MAX_LENGTH || !URL.canParse(value)) return false;
  const { origin, protocol, hostname, port } = new URL(value);
  const isMicrosoft = protocol === "https:" && port === "" && hostname.endsWith(MICROSOFT_PUSH_SUFFIX);
  return isMicrosoft || PUSH_ORIGINS.includes(origin);
}

export function parseEndpoint(value: unknown): Endpoint | null {
  return typeof value === "string" && isEndpoint(value) ? value : null;
}

// Reads `{ endpoint }`, which names the device a request is about.
export function parseDevice(body: unknown): Endpoint | null {
  const hasEndpoint = typeof body === "object" && body !== null && "endpoint" in body;
  return hasEndpoint ? parseEndpoint(body.endpoint) : null;
}

export async function parseSubscription(value: unknown): Promise<NewSubscription | null> {
  if (typeof value !== "object" || value === null || !("endpoint" in value) || !("p256dh" in value) || !("auth" in value)) return null;
  const { p256dh, auth } = value;
  const endpoint = parseEndpoint(value.endpoint);
  if (endpoint === null || typeof p256dh !== "string" || typeof auth !== "string") return null;
  try {
    await importBrowserKey(p256dh);
    return fromBase64Url(auth).length === AUTH_BYTES ? { endpoint, p256dh, auth } : null;
  } catch {
    return null;
  }
}

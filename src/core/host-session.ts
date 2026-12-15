import { getCookie, guestName, toHex, type EventRow, type Plan } from "./event";
import { findSessionEmail } from "./queries";

export const SESSION_COOKIE = "session";
export const SESSION_TTL_S = 30 * 24 * 60 * 60;
const HOST_NAME = "Host";

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

export function sessionCookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

const SESSION_LOOKUPS = new WeakMap<Request, Promise<string | null>>();

export function sessionEmail(request: Request, env: Env): Promise<string | null> {
  const cached = SESSION_LOOKUPS.get(request);
  if (cached) return cached;
  const lookup = readSessionEmail(request, env);
  SESSION_LOOKUPS.set(request, lookup);
  return lookup;
}

async function readSessionEmail(request: Request, env: Env): Promise<string | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return findSessionEmail(env, await hashToken(token));
}

declare const HOSTS: unique symbol;

export type EventHost = { readonly [HOSTS]: true; role: "host"; eventId: number };

// The only place that decides whether the signed-in person hosts this event, and the only place that builds an EventHost.
export async function eventHost(request: Request, env: Env, event: { id: number; host_email: string }): Promise<EventHost | null> {
  const email = await sessionEmail(request, env);
  const isHost = email !== null && email === event.host_email;
  if (!isHost) return null;
  return { role: "host", eventId: event.id } as EventHost;
}

declare const OWNED: unique symbol;

// Built only by ownedEvent in src/host.tsx, so handlers that take one never check ownership again.
export type OwnedEvent = EventRow & {
  readonly [OWNED]: true;
  extended: number;
  kit_line: string | null;
  faces_enabled: number;
  protected: number;
  cover_photo_id: string | null;
  welcome_note: string | null;
  welcome_signature: string | null;
  checklist_done: string;
  approval_required: number;
  just_me: number;
  invite_only: number;
  reveal_mode: string;
  reveal_at: number | null;
  plan: Plan;
};

export async function actingName(request: Request, env: Env, event: EventRow): Promise<string | null> {
  const name = guestName(request);
  if (name) return name;
  return (await eventHost(request, env, event)) ? HOST_NAME : null;
}

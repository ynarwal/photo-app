import { countedMedia } from "../../core/clip-words";
import { hostPagePath } from "../../core/host-pages";
import { readPushKey, type PushKey } from "./keys";
import { sendPush, type PushMessage } from "./push";
import { dropGuestSubscription, dropSubscription, dueGuestNotifications, dueNotifications, markFailed, markGuestFailed, markGuestNotified, markNotified, type DueGuestNotification, type DueNotification } from "./queries";

// A photo's time is set just before its row is written, so the newest minute waits for the next run.
const SETTLE_MS = 60 * 1000;
// Workers' free plan allows 50 outside requests a run. Devices past this go first in the next run.
const DEVICES_PER_RUN = 40;
const GUEST_GAP_MS = 60 * 60 * 1000;

// `photos` counts every arrival, videos included.
const countOf = (photos: number, clips = 0): string => countedMedia({ photos: photos - clips, clips }, "new");

export function photosMessage({ eventId, eventName, photos, clips, waiting }: Pick<DueNotification, "eventId" | "eventName" | "photos" | "waiting"> & { clips?: number }): PushMessage {
  const arrived = countOf(photos, clips);
  return {
    title: eventName,
    body: waiting > 0 ? `${arrived}, ${waiting} to approve` : arrived,
    url: hostPagePath(eventId, "share"),
    tag: `event-${eventId}`,
  };
}

type Turn = { hasFailed: boolean; send: () => Promise<void> };

async function notifyHost(env: Env, key: PushKey, due: DueNotification, now: number): Promise<void> {
  const result = await sendPush(key, due, photosMessage(due));
  if (result === "sent") await markNotified(env, due.id, now - SETTLE_MS);
  if (result === "gone") await dropSubscription(env, due.id);
  if (result === "failed") await markFailed(env, due.id, now);
}

async function hostTurns(env: Env, now: number): Promise<Turn[]> {
  const key = await readPushKey(env);
  if (!key) return [];
  const due = await dueNotifications(env, now - SETTLE_MS, now, DEVICES_PER_RUN);
  return due.map((device) => ({ hasFailed: device.hasFailed, send: () => notifyHost(env, key, device, now) }));
}

export function guestPhotosMessage({ eventName, shareToken, icon, photos, clips }: Pick<DueGuestNotification, "eventName" | "shareToken" | "icon" | "photos"> & { clips?: number }): PushMessage {
  return { title: eventName, body: countOf(photos, clips), url: `/e/${shareToken}`, tag: `event-${shareToken}`, icon };
}

async function notifyGuest(env: Env, key: PushKey, due: DueGuestNotification, now: number): Promise<void> {
  const result = await sendPush(key, due, guestPhotosMessage(due));
  if (result === "sent") await markGuestNotified(env, due.id, now - SETTLE_MS);
  if (result === "gone") await dropGuestSubscription(env, due.id);
  if (result === "failed") await markGuestFailed(env, due.id, now);
}

async function guestTurns(env: Env, now: number): Promise<Turn[]> {
  const key = await readPushKey(env);
  if (!key) return [];
  const until = now - SETTLE_MS;
  const due = await dueGuestNotifications(env, until, now, until - GUEST_GAP_MS, DEVICES_PER_RUN);
  return due.map((device) => ({ hasFailed: device.hasFailed, send: () => notifyGuest(env, key, device, now) }));
}

// Waits for every one, even when an earlier one threw.
async function finishAll<T>(work: Promise<T>[]): Promise<{ done: T[]; errors: unknown[] }> {
  const results = await Promise.allSettled(work);
  return {
    done: results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])),
    errors: results.flatMap((result) => (result.status === "rejected" ? [result.reason] : [])),
  };
}

// Hosts go first, and guests share what is left. Devices that failed last time wait until everyone else has had a turn, so phones that always refuse can't use up the run.
async function takeTurns(...lists: Promise<Turn[]>[]): Promise<void> {
  const found = await finishAll(lists);
  const turns = found.done.flat();
  const inOrder = [...turns.filter((turn) => !turn.hasFailed), ...turns.filter((turn) => turn.hasFailed)];
  const sent = await finishAll(inOrder.slice(0, DEVICES_PER_RUN).map((turn) => turn.send()));
  const errors = [...found.errors, ...sent.errors];
  for (const error of errors) console.error(`notification failed: ${error instanceof Error ? error.message : "unknown error"}`);
  if (errors.length > 0) throw errors[0];
}

export const notifyHosts = (env: Env, now = Date.now()): Promise<void> => takeTurns(hostTurns(env, now));
export const notifyGuests = (env: Env, now = Date.now()): Promise<void> => takeTurns(guestTurns(env, now));
export const notifyEveryone = (env: Env, now = Date.now()): Promise<void> => takeTurns(hostTurns(env, now), guestTurns(env, now));

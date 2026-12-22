import { countedMedia } from "../../core/clip-words";
import { hostPagePath } from "../../core/host-pages";
import { readPushKey, type PushKey } from "./keys";
import { sendPush, type PushMessage } from "./push";
import { dropGuestSubscription, dropSubscription, dueGuestNotifications, dueNotifications, markGuestNotified, markNotified, type DueGuestNotification, type DueNotification } from "./queries";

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

async function notify(env: Env, key: PushKey, due: DueNotification, until: number): Promise<void> {
  const result = await sendPush(key, due, photosMessage(due));
  if (result === "sent") await markNotified(env, due.id, until);
  if (result === "gone") await dropSubscription(env, due.id);
}

// Returns how many devices were due, which come out of the run's limit.
export async function notifyHosts(env: Env, now = Date.now()): Promise<number> {
  const key = await readPushKey(env);
  if (!key) return 0;
  const until = now - SETTLE_MS;
  const due = await dueNotifications(env, until, now, DEVICES_PER_RUN);
  await Promise.all(due.map((device) => notify(env, key, device, until)));
  return due.length;
}

export function guestPhotosMessage({ eventName, shareToken, icon, photos, clips }: Pick<DueGuestNotification, "eventName" | "shareToken" | "icon" | "photos"> & { clips?: number }): PushMessage {
  return { title: eventName, body: countOf(photos, clips), url: `/e/${shareToken}`, tag: `event-${shareToken}`, icon };
}

async function notifyGuest(env: Env, key: PushKey, due: DueGuestNotification, until: number): Promise<void> {
  const result = await sendPush(key, due, guestPhotosMessage(due));
  if (result === "sent") await markGuestNotified(env, due.id, until);
  if (result === "gone") await dropGuestSubscription(env, due.id);
}

export async function notifyGuests(env: Env, now = Date.now(), limit = DEVICES_PER_RUN): Promise<void> {
  const key = await readPushKey(env);
  if (!key) return;
  const until = now - SETTLE_MS;
  const due = await dueGuestNotifications(env, until, now, until - GUEST_GAP_MS, limit);
  await Promise.all(due.map((device) => notifyGuest(env, key, device, until)));
}

// Hosts go first, and guests share what is left of the run.
export async function notifyEveryone(env: Env, now = Date.now()): Promise<void> {
  const hostDevices = await notifyHosts(env, now);
  await notifyGuests(env, now, DEVICES_PER_RUN - hostDevices);
}

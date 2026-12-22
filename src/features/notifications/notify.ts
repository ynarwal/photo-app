import { hostPagePath } from "../../core/host-pages";
import { readPushKey, type PushKey } from "./keys";
import { sendPush, type PushMessage } from "./push";
import { dropSubscription, dueNotifications, markNotified, type DueNotification } from "./queries";

// A photo's time is set just before its row is written, so the newest minute waits for the next run.
const SETTLE_MS = 60 * 1000;
// Workers' free plan allows 50 outside requests a run. Devices past this go first in the next run.
const DEVICES_PER_RUN = 40;

export function photosMessage({ eventId, eventName, photos, waiting }: Pick<DueNotification, "eventId" | "eventName" | "photos" | "waiting">): PushMessage {
  const arrived = photos === 1 ? "1 new photo" : `${photos} new photos`;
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

export async function notifyHosts(env: Env, now = Date.now()): Promise<void> {
  const key = await readPushKey(env);
  if (!key) return;
  const until = now - SETTLE_MS;
  const due = await dueNotifications(env, until, now, DEVICES_PER_RUN);
  await Promise.all(due.map((device) => notify(env, key, device, until)));
}

import type { EventRow } from "../../core/event";
import { FROM_ADDRESS, emailBody } from "../../core/email";
import { SHARE_ORIGIN, formatCount, photoCount } from "../../core/html";
import { calendarDaysLeft, expiryDate } from "./views";
import {
  WARNINGS,
  deleteEvent,
  deleteStaleSignIns,
  downloadLink,
  dueDigests,
  dueRecaps,
  dueSummaries,
  dueWarnings,
  expiredEventIds,
  markDigestSent,
  markRecapSent,
  markSummarySent,
  markWarned,
  photosSinceDigest,
  starredPhotos,
} from "./queries";

const DIGEST_THUMBS = 4;

// One item that throws is logged and skipped, so the rest still run. Returns how many failed.
// The log has the job name and error message only: no ids, tokens or emails.
async function eachItem<T>(job: string, items: T[], work: (item: T) => Promise<void>): Promise<number> {
  let failed = 0;
  for (const item of items) {
    try {
      await work(item);
    } catch (error) {
      failed++;
      console.error(`nightly ${job} item failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  return failed;
}

function throwIfFailed(job: string, failed: number): void {
  if (failed > 0) throw new Error(`${job}: ${failed} failed`);
}

async function sendWarning(env: Env, event: EventRow, now: number): Promise<boolean> {
  const days = calendarDaysLeft(event.expires_at, now);
  const zip = await downloadLink(env, event.id);
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: event.host_email,
      subject: `${event.name} will be deleted on ${expiryDate(event)}`,
      ...emailBody({
        preheader: `Extend ${event.name} or download its photos before ${expiryDate(event)}`,
        eventName: event.name,
        wrapper: event.wrapper,
        paragraphs: [`Your event "${event.name}" expires in ${days} ${days === 1 ? "day" : "days"}, on ${expiryDate(event)}. After that the event and all its photos are deleted for good.`, "You can extend it once by another 90 days."],
        button: { label: "Extend the event", url: `${SHARE_ORIGIN}/host` },
        secondary: { intro: "Or download every photo first:", label: "Download a zip", url: zip },
      }),
    }),
  });
  return sent.ok;
}

export async function runDigests(env: Env, now = Date.now()): Promise<void> {
  const failed = await eachItem("digests", await dueDigests(env, now), async (sub) => {
    const fresh = await photosSinceDigest(env, sub);
    const n = fresh.length;
    if (n === 0) return;
    const link = `${SHARE_ORIGIN}/e/${sub.share_token}`;
    const unsubscribe = `${SHARE_ORIGIN}/unsubscribe/${sub.token}`;
    const verb = n === 1 ? "was" : "were";
    const thumbUrls = sub.protected ? [] : fresh.slice(0, DIGEST_THUMBS).map((p) => `${link}/photos/${p.id}/thumb`);
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: sub.email,
        subject: `${photoCount(n)} added to ${sub.name}`,
        ...emailBody({
          preheader: `${photoCount(n)} ${verb} added to ${sub.name}`,
          eventName: sub.name,
          wrapper: sub.wrapper,
          paragraphs: [`${photoCount(n)} ${verb} added to "${sub.name}".`],
          thumbUrls,
          button: { label: "See them all", url: link },
          unsubscribeUrl: unsubscribe,
        }),
        headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!sent.ok) return;
    await markDigestSent(env, sub.id, now);
  });
  throwIfFailed("digests", failed);
}

export async function runRecaps(env: Env, now = Date.now()): Promise<void> {
  const failed = await eachItem("recaps", await dueRecaps(env, now), async (sub) => {
    const starred = await starredPhotos(env, sub.event_id);
    if (starred.length === 0) return;
    const link = `${SHARE_ORIGIN}/e/${sub.share_token}`;
    const unsubscribe = `${SHARE_ORIGIN}/unsubscribe/${sub.token}`;
    const ownEvent = `${SHARE_ORIGIN}/login`;
    const thumbUrls = sub.protected ? [] : starred.map((p) => `${link}/photos/${p.id}/thumb`);
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: sub.email,
        subject: `Highlights from ${sub.name}`,
        ...emailBody({
          preheader: `The host picked the best photos from ${sub.name}`,
          eventName: sub.name,
          wrapper: sub.wrapper,
          paragraphs: [`The host picked the highlights from "${sub.name}".`],
          thumbUrls,
          button: { label: "See the event", url: link },
          secondary: { intro: "Want photos from your own event?", label: "Make your own event", url: ownEvent },
          unsubscribeUrl: unsubscribe,
        }),
        headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!sent.ok) return;
    await markRecapSent(env, sub.id, now);
  });
  throwIfFailed("recaps", failed);
}

export async function runHostSummaries(env: Env, now = Date.now()): Promise<void> {
  const failed = await eachItem("host summaries", await dueSummaries(env, now), async (event) => {
    const zip = await downloadLink(env, event.id);
    const guests = `${formatCount(event.guests)} ${event.guests === 1 ? "guest" : "guests"}`;
    const waiting = event.waiting > 0 ? `\n\n${photoCount(event.waiting)} ${event.waiting === 1 ? "is" : "are"} waiting for your approval.` : "";
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM_ADDRESS,
        to: event.host_email,
        subject: `${photoCount(event.photos)} from ${guests} at ${event.name}`,
        ...emailBody({
          preheader: `${photoCount(event.photos)} from ${guests} at ${event.name}`,
          eventName: event.name,
          wrapper: event.wrapper,
          paragraphs: [`${photoCount(event.photos)} came in from ${guests} at "${event.name}".`, ...(event.waiting > 0 ? [waiting.trim()] : [])],
          button: { label: "See the event", url: `${SHARE_ORIGIN}/host/events/${event.id}` },
          secondary: { intro: "Or download every photo:", label: "Download a zip", url: zip },
        }),
      }),
    });
    if (!sent.ok) return;
    await markSummarySent(env, event.id, now);
  });
  throwIfFailed("host summaries", failed);
}

export async function runExpiry(env: Env, now = Date.now()): Promise<void> {
  let failed = await eachItem("expiry deletion", await expiredEventIds(env, now), (id) => deleteEvent(env, id));
  await deleteStaleSignIns(env, now);

  for (const warning of WARNINGS) {
    failed += await eachItem("expiry warnings", await dueWarnings(env, warning, now), async (event) => {
      if (!(await sendWarning(env, event, now))) return;
      await markWarned(env, warning, event.id, now);
    });
  }
  throwIfFailed("expiry", failed);
}

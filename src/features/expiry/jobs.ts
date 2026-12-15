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
  for (const sub of await dueDigests(env, now)) {
    const fresh = await photosSinceDigest(env, sub);
    const n = fresh.length;
    if (n === 0) continue;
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
    if (!sent.ok) continue;
    await markDigestSent(env, sub.id, now);
  }
}

export async function runRecaps(env: Env, now = Date.now()): Promise<void> {
  for (const sub of await dueRecaps(env, now)) {
    const starred = await starredPhotos(env, sub.event_id);
    if (starred.length === 0) continue;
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
    if (!sent.ok) continue;
    await markRecapSent(env, sub.id, now);
  }
}

export async function runHostSummaries(env: Env, now = Date.now()): Promise<void> {
  for (const event of await dueSummaries(env, now)) {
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
    if (!sent.ok) continue;
    await markSummarySent(env, event.id, now);
  }
}

export async function runExpiry(env: Env, now = Date.now()): Promise<void> {
  for (const id of await expiredEventIds(env, now)) await deleteEvent(env, id);
  await deleteStaleSignIns(env, now);

  for (const warning of WARNINGS) {
    for (const event of await dueWarnings(env, warning, now)) {
      if (!(await sendWarning(env, event, now))) continue;
      await markWarned(env, warning, event.id, now);
    }
  }
}

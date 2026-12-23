import { emailBody, emailCompany, sendEmail } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { SHARE_ORIGIN, formatCount, formatEventDate, photoCount } from "../../core/html";
import { originFor } from "../../core/site";
import { calendarDaysLeft, expiryDate } from "./views";
import {
  WARNINGS,
  deleteEvent,
  deleteStaleAccess,
  downloadLink,
  dueDigests,
  dueRecaps,
  dueSummaries,
  dueWarnings,
  expiredEventIds,
  keepForDate,
  markDigestSent,
  markRecapSent,
  markSummarySent,
  markWarned,
  photosSinceDigest,
  starredPhotos,
  type ExpiringEvent,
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

async function sendWarning(env: Env, event: ExpiringEvent, now: number): Promise<boolean> {
  const days = calendarDaysLeft(event.expires_at, now);
  const zip = await downloadLink(env, event);
  const cover = await findEmailCover(env, event.id, now);
  const expiryDay = formatEventDate(expiryDate(event), now);
  const expires = `Your event "${event.name}" expires in ${days} ${days === 1 ? "day" : "days"}, on ${expiryDay}. After that the event and all its photos are deleted for good.`;
  const options =
    event.extended === 0
      ? {
          preheader: `Extend ${event.name} or download its photos before ${expiryDay}`,
          paragraphs: [expires, "You can extend it once by another 90 days."],
          button: { label: "Extend the event", url: `${SHARE_ORIGIN}/host/events/${event.id}` },
          secondary: { intro: "Or download every photo first:", label: "Download a zip", url: zip },
        }
      : {
          preheader: `Download the photos from ${event.name} before ${expiryDay}`,
          paragraphs: [expires, "You have already extended it, so download every photo you want to keep before then."],
          button: { label: "Download a zip", url: zip },
        };
  return sendHostEmail(env, "expiry-warning", event.id, {
    subject: `Deleted on ${expiryDay}: ${event.name}`,
    ...emailBody({ eventName: event.name, company: emailCompany(event), coverUrl: cover?.url ?? null, ...options }),
  });
}

export async function runDigests(env: Env, now = Date.now()): Promise<void> {
  const failed = await eachItem("digests", await dueDigests(env, now), async (sub) => {
    const fresh = await photosSinceDigest(env, sub);
    const n = fresh.length;
    if (n === 0) return;
    const link = `${originFor(sub)}/e/${sub.share_token}`;
    const unsubscribe = `${originFor(sub)}/unsubscribe/${sub.token}`;
    const verb = n === 1 ? "was" : "were";
    const cover = await findEmailCover(env, sub.event_id, now);
    const thumbUrls = sub.protected ? [] : fresh.filter((p) => p.id !== cover?.id).slice(0, DIGEST_THUMBS).map((p) => `${link}/photos/${p.id}/thumb`);
    const sent = await sendEmail(env, "digest", {
      to: sub.email,
      subject: `${photoCount(n)} added to ${sub.name}`,
      ...emailBody({
        preheader: `${photoCount(n)} ${verb} added to ${sub.name}`,
        eventName: sub.name,
        company: emailCompany(sub),
        coverUrl: cover?.url ?? null,
        paragraphs: [`${photoCount(n)} ${verb} added to "${sub.name}".`],
        thumbUrls,
        button: { label: n === 1 ? "See it" : "See them all", url: link },
        unsubscribeUrl: unsubscribe,
      }),
      headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    if (!sent) return;
    await markDigestSent(env, sub.id, now);
  });
  throwIfFailed("digests", failed);
}

export async function runRecaps(env: Env, now = Date.now()): Promise<void> {
  const failed = await eachItem("recaps", await dueRecaps(env, now), async (sub) => {
    const starred = await starredPhotos(env, sub.event_id);
    if (starred.length === 0) return;
    const link = `${originFor(sub)}/e/${sub.share_token}`;
    const unsubscribe = `${originFor(sub)}/unsubscribe/${sub.token}`;
    const company = emailCompany(sub);
    const cover = await findEmailCover(env, sub.event_id, now);
    const ownEvent = { intro: "Want photos from your own event?", label: "Make your own event", url: `${SHARE_ORIGIN}/host/new` };
    const thumbUrls = sub.protected ? [] : starred.filter((p) => p.id !== cover?.id).map((p) => `${link}/photos/${p.id}/thumb`);
    const sent = await sendEmail(env, "recap", {
      to: sub.email,
      subject: `Highlights from ${sub.name}`,
      ...emailBody({
        preheader: `The host picked the best photos from ${sub.name}`,
        eventName: sub.name,
        company,
        coverUrl: cover?.url ?? null,
        paragraphs: [`The host picked the highlights from "${sub.name}".`],
        thumbUrls,
        button: { label: "See the event", url: link },
        secondary: company ? null : ownEvent,
        unsubscribeUrl: unsubscribe,
      }),
      headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    if (!sent) return;
    await markRecapSent(env, sub.id, now);
  });
  throwIfFailed("recaps", failed);
}

export async function runHostSummaries(env: Env, now = Date.now()): Promise<void> {
  const failed = await eachItem("host summaries", await dueSummaries(env, now), async (event) => {
    const zip = await downloadLink(env, event);
    const cover = await findEmailCover(env, event.id, now);
    const fromGuests = event.guests === 0 ? "" : ` from ${formatCount(event.guests)} ${event.guests === 1 ? "guest" : "guests"}`;
    const waiting = event.waiting > 0 ? `\n\n${photoCount(event.waiting)} ${event.waiting === 1 ? "is" : "are"} waiting for your approval.` : "";
    const sent = await sendHostEmail(env, "host-summary", event.id, {
      subject: `${photoCount(event.photos)}${fromGuests} at ${event.name}`,
      ...emailBody({
        preheader: `${photoCount(event.photos)}${fromGuests} at ${event.name}`,
        eventName: event.name,
        company: emailCompany(event),
        coverUrl: cover?.url ?? null,
        paragraphs: [`${photoCount(event.photos)} came in${fromGuests} at "${event.name}".`, ...(event.waiting > 0 ? [waiting.trim()] : [])],
        button: { label: "See the event", url: `${SHARE_ORIGIN}/host/events/${event.id}` },
        secondary: { intro: "Or download every photo:", label: "Download a zip", url: zip },
      }),
    });
    if (!sent) return;
    await markSummarySent(env, event.id, now);
  });
  throwIfFailed("host summaries", failed);
}

export async function runExpiry(env: Env, now = Date.now()): Promise<void> {
  await keepForDate(env).run();
  let failed = await eachItem("expiry deletion", await expiredEventIds(env, now), (id) => deleteEvent(env, id));
  await deleteStaleAccess(env, now);

  for (const warning of WARNINGS) {
    failed += await eachItem("expiry warnings", await dueWarnings(env, warning, now), async (event) => {
      if (!(await sendWarning(env, event, now))) return;
      await markWarned(env, warning, event.id, now);
    });
  }
  throwIfFailed("expiry", failed);
}

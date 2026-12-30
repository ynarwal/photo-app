import { emailBody, emailCompany, sendEmail } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { canExtend } from "../../core/event";
import { EXTENSION_DAYS, PAID_KEPT_DAYS } from "../../core/kept-days";
import { SHARE_ORIGIN, formatCount, formatEventDate, photoCount } from "../../core/html";
import { originFor } from "../../core/site";
import { calendarDaysLeft, expiryDate } from "./views";
import {
  DIGEST_SENT,
  RECAP_SENT,
  SUMMARY_SENT,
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
  nightlyCleanupAt,
  photosSinceDigest,
  recordNightlyCleanup,
  recordWarningFailure,
  starredPhotos,
  swapSentAt,
  warningSent,
  type ExpiringEvent,
  type RecapSubscriber,
  type Subscriber,
  type SummaryEvent,
  type WarningRun,
} from "./queries";

const DIGEST_THUMBS = 4;

type SendRun = (env: Env, now: number, dueBy: number) => Promise<void>;

// Marks the email sent before sending it, so two runs at once can't both send it, and unmarks it when nothing went out.
async function sendOnce(claim: () => Promise<boolean>, release: () => Promise<boolean>, send: () => Promise<boolean>): Promise<void> {
  if (!(await claim())) return;
  let sent = false;
  try {
    sent = await send();
  } finally {
    if (!sent) await release();
  }
}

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

function warningWords(event: ExpiringEvent, expires: string, expiryDay: string, zip: string) {
  if (event.extended) {
    return {
      preheader: `Download the photos from ${event.name} before ${expiryDay}`,
      paragraphs: [expires, "You have already extended it, so download every photo you want to keep before then."],
      button: { label: "Download a zip", url: zip },
    };
  }
  const secondary = { intro: "Or download every photo first:", label: "Download a zip", url: zip };
  const hostPage = `${SHARE_ORIGIN}/host/events/${event.id}`;
  if (canExtend(event)) {
    return {
      preheader: `Extend ${event.name} or download its photos before ${expiryDay}`,
      paragraphs: [expires, `You can extend it once by another ${EXTENSION_DAYS} days.`],
      button: { label: "Extend the event", url: hostPage },
      secondary,
    };
  }
  return {
    preheader: `Upgrade ${event.name} or download its photos before ${expiryDay}`,
    paragraphs: [expires, `A free event can’t be extended. A paid one is kept for ${PAID_KEPT_DAYS} days after its last day, and you can extend it once by another ${EXTENSION_DAYS} days.`],
    button: { label: "Upgrade the event", url: `${hostPage}/upgrade` },
    secondary,
  };
}

async function sendWarning(env: Env, event: ExpiringEvent, now: number): Promise<boolean> {
  const days = calendarDaysLeft(event.expires_at, now);
  const zip = await downloadLink(env, event);
  const cover = await findEmailCover(env, event.id, now);
  const expiryDay = formatEventDate(expiryDate(event), now);
  const expires = `Your event "${event.name}" expires in ${days} ${days === 1 ? "day" : "days"}, on ${expiryDay}. After that the event and all its photos are deleted for good.`;
  return sendHostEmail(env, "expiry-warning", event.id, {
    subject: `Deleted on ${expiryDay}: ${event.name}`,
    ...emailBody({ eventName: event.name, company: emailCompany(event), cover, ...warningWords(event, expires, expiryDay, zip) }),
  });
}

export async function runDigests(env: Env, now = Date.now(), dueBy = now): Promise<void> {
  const failed = await eachItem("digests", await dueDigests(env, now, dueBy), (sub) =>
    sendOnce(
      () => swapSentAt(env, DIGEST_SENT, sub.id, sub.last_sent_at, now),
      () => swapSentAt(env, DIGEST_SENT, sub.id, now, sub.last_sent_at),
      () => sendDigest(env, sub, now),
    ),
  );
  throwIfFailed("digests", failed);
}

async function sendDigest(env: Env, sub: Subscriber, now: number): Promise<boolean> {
  const fresh = await photosSinceDigest(env, sub);
  const n = fresh.length;
  if (n === 0) return false;
  const link = `${originFor(sub)}/e/${sub.share_token}`;
  const unsubscribe = `${originFor(sub)}/unsubscribe/${sub.token}`;
  const verb = n === 1 ? "was" : "were";
  const cover = await findEmailCover(env, sub.event_id, now);
  const thumbUrls = sub.protected ? [] : fresh.filter((p) => p.id !== cover?.id).slice(0, DIGEST_THUMBS).map((p) => `${link}/photos/${p.id}/thumb`);
  return sendEmail(env, "digest", {
    to: sub.email,
    subject: `${photoCount(n)} added to ${sub.name}`,
    ...emailBody({
      preheader: `${photoCount(n)} ${verb} added to ${sub.name}`,
      eventName: sub.name,
      company: emailCompany(sub),
      cover,
      paragraphs: [`${photoCount(n)} ${verb} added to "${sub.name}".`],
      thumbUrls,
      button: { label: n === 1 ? "See it" : "See them all", url: link },
      unsubscribeUrl: unsubscribe,
    }),
    headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
}

export async function runRecaps(env: Env, now = Date.now(), dueBy = now): Promise<void> {
  const failed = await eachItem("recaps", await dueRecaps(env, now, dueBy), (sub) =>
    sendOnce(
      () => swapSentAt(env, RECAP_SENT, sub.id, null, now),
      () => swapSentAt(env, RECAP_SENT, sub.id, now, null),
      () => sendRecap(env, sub, now),
    ),
  );
  throwIfFailed("recaps", failed);
}

async function sendRecap(env: Env, sub: RecapSubscriber, now: number): Promise<boolean> {
  const starred = await starredPhotos(env, sub.event_id);
  if (starred.length === 0) return false;
  const link = `${originFor(sub)}/e/${sub.share_token}`;
  const unsubscribe = `${originFor(sub)}/unsubscribe/${sub.token}`;
  const company = emailCompany(sub);
  const cover = await findEmailCover(env, sub.event_id, now);
  const ownEvent = { intro: "Want photos from your own event?", label: "Make your own event", url: `${SHARE_ORIGIN}/host/new` };
  const thumbUrls = sub.protected ? [] : starred.filter((p) => p.id !== cover?.id).map((p) => `${link}/photos/${p.id}/thumb`);
  return sendEmail(env, "recap", {
    to: sub.email,
    subject: `Highlights from ${sub.name}`,
    ...emailBody({
      preheader: `The host picked the best photos from ${sub.name}`,
      eventName: sub.name,
      company,
      cover,
      paragraphs: [`The host picked the highlights from "${sub.name}".`],
      thumbUrls,
      button: { label: "See the event", url: link },
      secondary: company ? null : ownEvent,
      unsubscribeUrl: unsubscribe,
    }),
    headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
}

export async function runHostSummaries(env: Env, now = Date.now(), dueBy = now): Promise<void> {
  const failed = await eachItem("host summaries", await dueSummaries(env, now, dueBy), (event) =>
    sendOnce(
      () => swapSentAt(env, SUMMARY_SENT, event.id, null, now),
      () => swapSentAt(env, SUMMARY_SENT, event.id, now, null),
      () => sendSummary(env, event, now),
    ),
  );
  throwIfFailed("host summaries", failed);
}

async function sendSummary(env: Env, event: SummaryEvent, now: number): Promise<boolean> {
  const zip = await downloadLink(env, event);
  const cover = await findEmailCover(env, event.id, now);
  const fromGuests = event.guests === 0 ? "" : ` from ${formatCount(event.guests)} ${event.guests === 1 ? "guest" : "guests"}`;
  const waiting = event.waiting > 0 ? `\n\n${photoCount(event.waiting)} ${event.waiting === 1 ? "is" : "are"} waiting for your approval.` : "";
  return sendHostEmail(env, "host-summary", event.id, {
    subject: `${photoCount(event.photos)}${fromGuests} at ${event.name}`,
    ...emailBody({
      preheader: `${photoCount(event.photos)}${fromGuests} at ${event.name}`,
      eventName: event.name,
      company: emailCompany(event),
      cover,
      paragraphs: [`${photoCount(event.photos)} came in${fromGuests} at "${event.name}".`, ...(event.waiting > 0 ? [waiting.trim()] : [])],
      button: { label: "See the event", url: `${SHARE_ORIGIN}/host/events/${event.id}` },
      secondary: { intro: "Or download every photo:", label: "Download a zip", url: zip },
    }),
  });
}

export async function runExpiry(env: Env, now = Date.now()): Promise<void> {
  await keepForDate(env).run();
  let failed = await eachItem("expiry deletion", await expiredEventIds(env, now), (id) => deleteEvent(env, id));
  failed += await eachItem("old access cleanup", [now], (time) => deleteStaleAccess(env, time));
  await recordNightlyCleanup(env, now);
  failed += await sendWarnings(env, "nightly", now, now);
  throwIfFailed("expiry", failed);
}

async function runCatchUpWarnings(env: Env, now: number, dueBy: number): Promise<void> {
  throwIfFailed("expiry warnings", await sendWarnings(env, "catch-up", now, dueBy));
}

async function sendWarnings(env: Env, run: WarningRun, now: number, dueBy: number): Promise<number> {
  let failed = 0;
  for (const warning of WARNINGS) {
    const sent = warningSent(warning);
    failed += await eachItem("expiry warnings", await dueWarnings(env, warning, run, now, dueBy), (event) =>
      sendOnce(
        () => swapSentAt(env, sent, event.id, null, now),
        async () => {
          await recordWarningFailure(env, event.id, run, now, dueBy);
          return swapSentAt(env, sent, event.id, now, null);
        },
        () => sendWarning(env, event, now),
      ),
    );
  }
  return failed;
}

// In this order, so a deleted event's guests get no digest.
const NIGHTLY_STEPS: { name: string; run: SendRun }[] = [
  { name: "expiry", run: (env, now) => runExpiry(env, now) },
  { name: "digests", run: runDigests },
  { name: "recaps", run: runRecaps },
  { name: "host summaries", run: runHostSummaries },
];

const CATCH_UP_STEPS: { name: string; run: SendRun }[] = [
  { name: "expiry warnings", run: runCatchUpWarnings },
  { name: "digests", run: runDigests },
  { name: "recaps", run: runRecaps },
  { name: "host summaries", run: runHostSummaries },
];

// Each step runs even when an earlier one threw; the run still ends in an error naming the failures.
async function runSteps(label: string, steps: { name: string; run: SendRun }[], env: Env, now: number, dueBy: number): Promise<void> {
  const failed: string[] = [];
  for (const step of steps) {
    try {
      await step.run(env, now, dueBy);
    } catch (error) {
      console.error(`${label} ${step.name} failed: ${error instanceof Error ? error.message : "unknown error"}`);
      failed.push(step.name);
    }
  }
  if (failed.length > 0) throw new Error(`steps failed: ${failed.join(", ")}`);
}

export function runNightly(env: Env, now = Date.now()): Promise<void> {
  return runSteps("nightly", NIGHTLY_STEPS, env, now, now);
}

// Every five minutes: the emails that were due at the last nightly run and haven't gone out yet, a capped batch of each.
// Nothing that became due since then, so warnings and the rest still go out on the nightly schedule,
// except a host summary timed to the morning in the host's own time zone.
// A warning that failed is tried again only a few times, spaced over the hour after it failed.
export async function runEmailCatchUp(env: Env, now = Date.now()): Promise<void> {
  const dueBy = await nightlyCleanupAt(env);
  if (dueBy === null) return;
  await runSteps("catch-up", CATCH_UP_STEPS, env, now, dueBy);
}

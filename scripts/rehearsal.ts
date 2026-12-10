declare const process: { env: Record<string, string | undefined>; argv: string[]; exit(code: number): never };

const GUESTS = 150;
const PHOTOS_PER_GUEST = 20;
const DURATION_MS = 60 * 60 * 1000;
const SLOW_MS = 3000;
const EVENT_LINK_PATTERN = /^\/e\/([^/]+)\/?$/;
const TINY_JPEG = Uint8Array.from(
  atob(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=",
  ),
  (c) => c.charCodeAt(0),
);

export type RehearsalConfig = {
  site: string;
  eventLink: string;
  guests?: number;
  photosPerGuest?: number;
  durationMs?: number;
  slowMs?: number;
};
export type RehearsalReport = { total: number; failed: number; slow: number; slowMs: number };
type Fetch = (request: Request) => Promise<Response>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function formatReport(report: RehearsalReport): string {
  return [
    `Total requests: ${report.total}`,
    `Failed requests: ${report.failed}`,
    `Slow requests (over ${report.slowMs} ms): ${report.slow}`,
  ].join("\n");
}

export async function runRehearsal(config: RehearsalConfig, fetchFn: Fetch = fetch): Promise<RehearsalReport> {
  const guests = config.guests ?? GUESTS;
  const photosPerGuest = config.photosPerGuest ?? PHOTOS_PER_GUEST;
  const durationMs = config.durationMs ?? DURATION_MS;
  const slowMs = config.slowMs ?? SLOW_MS;
  const site = config.site.replace(/\/+$/, "");
  const match = EVENT_LINK_PATTERN.exec(new URL(config.eventLink).pathname);
  if (!match) throw new Error("event link must look like https://host/e/<token>");
  const eventUrl = `${site}/e/${match[1]}`;
  const report: RehearsalReport = { total: 0, failed: 0, slow: 0, slowMs };

  async function timed(request: Request, expectedStatus: number): Promise<void> {
    const started = Date.now();
    let ok = false;
    try {
      ok = (await fetchFn(request)).status === expectedStatus;
    } catch {
      ok = false;
    }
    report.total += 1;
    if (!ok) report.failed += 1;
    if (Date.now() - started > slowMs) report.slow += 1;
  }

  async function guest(index: number): Promise<void> {
    const cookie = `guest_name=${encodeURIComponent(`Rehearsal guest ${index + 1}`)}`;
    const gap = photosPerGuest > 0 ? durationMs / photosPerGuest : 0;
    await sleep(Math.random() * gap);
    await timed(new Request(eventUrl, { headers: { cookie } }), 200);
    for (let n = 0; n < photosPerGuest; n++) {
      const form = new FormData();
      form.set("original", new File([TINY_JPEG], "rehearsal.jpg", { type: "image/jpeg" }));
      form.set("thumb", new File([TINY_JPEG], "thumb.jpg", { type: "image/jpeg" }));
      await timed(new Request(`${eventUrl}/photos`, { method: "POST", body: form, headers: { cookie } }), 201);
      await sleep(gap);
    }
  }

  await Promise.all(Array.from({ length: guests }, (_, i) => guest(i)));
  return report;
}

if (process.argv[1]?.endsWith("rehearsal.ts")) {
  const [site, eventLink] = process.argv.slice(2);
  if (!site || !eventLink) {
    console.error("Usage: npm run rehearsal -- <site url> <test event link>");
    process.exit(1);
  }
  console.log(`Rehearsing ${GUESTS} guests x ${PHOTOS_PER_GUEST} photos over ${DURATION_MS / 60000} minutes against ${site}`);
  runRehearsal({ site, eventLink }).then(
    (report) => {
      console.log(formatReport(report));
      process.exit(0);
    },
    (err: unknown) => {
      console.error(`rehearsal failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    },
  );
}

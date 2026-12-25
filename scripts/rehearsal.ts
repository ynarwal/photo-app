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

const VIEWERS = 20;
const GRID_THUMBS = 60;
const THUMB_URL_PATTERN = /\/e\/(?!demo\/)[^/"]+\/photos\/[0-9a-f-]{36}\/thumb/g;

export type RehearsalConfig = {
  site: string;
  eventLink: string;
  guests?: number;
  photosPerGuest?: number;
  durationMs?: number;
  slowMs?: number;
  viewers?: number;
};
export type GridTimings = { viewers: number; thumbs: number; failed: number; p50Ms: number; p95Ms: number };
export type RehearsalReport = { total: number; failed: number; slow: number; slowMs: number; grid: GridTimings };
type Fetch = (request: Request) => Promise<Response>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function percentile(sorted: number[], p: number): number {
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.max(rank, 1) - 1] ?? 0;
}

export function formatReport(report: RehearsalReport): string {
  const grid = report.grid;
  return [
    `Total requests: ${report.total}`,
    `Failed requests: ${report.failed}`,
    `Slow requests (over ${report.slowMs} ms): ${report.slow}`,
    `Grid load (page + first ${GRID_THUMBS} thumbnails, ${grid.viewers} guests): p50 ${grid.p50Ms} ms, p95 ${grid.p95Ms} ms, ${grid.failed} failed`,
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
  const viewers = config.viewers ?? VIEWERS;
  const report: RehearsalReport = {
    total: 0,
    failed: 0,
    slow: 0,
    slowMs,
    grid: { viewers, thumbs: 0, failed: 0, p50Ms: 0, p95Ms: 0 },
  };

  async function timed(request: Request, expectedStatus: number): Promise<Response | null> {
    const started = Date.now();
    let response: Response | null = null;
    try {
      response = await fetchFn(request);
    } catch {
      response = null;
    }
    report.total += 1;
    if (response?.status !== expectedStatus) report.failed += 1;
    if (Date.now() - started > slowMs) report.slow += 1;
    return response;
  }

  async function guest(index: number): Promise<void> {
    const name = `guest_name=${encodeURIComponent(`Rehearsal guest ${index + 1}`)}`;
    const gap = photosPerGuest > 0 ? durationMs / photosPerGuest : 0;
    await sleep(Math.random() * gap);
    const page = await timed(new Request(eventUrl, { headers: { cookie: name } }), 200);
    // Uploads need the guest id the page signed, as a phone would keep it.
    const guestId = page?.headers.getSetCookie().find((set) => set.startsWith(`guest_id_${match![1]}=`))?.split(";")[0];
    const cookie = guestId ? `${name}; ${guestId}` : name;
    for (let n = 0; n < photosPerGuest; n++) {
      const form = new FormData();
      form.set("original", new File([TINY_JPEG], "rehearsal.jpg", { type: "image/jpeg" }));
      form.set("thumb", new File([TINY_JPEG], "thumb.jpg", { type: "image/jpeg" }));
      await timed(new Request(`${eventUrl}/photos`, { method: "POST", body: form, headers: { cookie } }), 201);
      await sleep(gap);
    }
  }

  async function okStatus(request: Request): Promise<boolean> {
    try {
      const response = await fetchFn(request);
      await response.arrayBuffer();
      return response.ok;
    } catch {
      return false;
    }
  }

  async function loadGrid(index: number): Promise<number> {
    const headers = { cookie: `guest_name=${encodeURIComponent(`Rehearsal viewer ${index + 1}`)}` };
    const started = Date.now();
    let html = "";
    try {
      const page = await fetchFn(new Request(eventUrl, { headers }));
      html = await page.text();
      if (!page.ok) report.grid.failed += 1;
    } catch {
      report.grid.failed += 1;
    }
    const thumbPaths = [...new Set(html.match(THUMB_URL_PATTERN) ?? [])].slice(0, GRID_THUMBS);
    const results = await Promise.all(thumbPaths.map((path) => okStatus(new Request(`${site}${path}`, { headers }))));
    report.grid.thumbs += thumbPaths.length;
    report.grid.failed += results.filter((ok) => !ok).length;
    return Date.now() - started;
  }

  await Promise.all(Array.from({ length: guests }, (_, i) => guest(i)));
  const loadTimes = await Promise.all(Array.from({ length: viewers }, (_, i) => loadGrid(i)));
  loadTimes.sort((a, b) => a - b);
  report.grid.p50Ms = percentile(loadTimes, 50);
  report.grid.p95Ms = percentile(loadTimes, 95);
  return report;
}

if (process.argv[1]?.endsWith("rehearsal.ts")) {
  const [site, eventLink] = process.argv.slice(2);
  if (!site || !eventLink) {
    console.error("Usage: npm run rehearsal -- <site url> <test event link>");
    process.exit(1);
  }
  console.log(`Rehearsing ${GUESTS} guests x ${PHOTOS_PER_GUEST} photos over ${DURATION_MS / 60000} minutes against ${site}, then ${VIEWERS} guests load the grid`);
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

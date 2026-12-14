declare const process: { env: Record<string, string | undefined>; argv: string[]; exit(code: number): never };

const SMOKE_TIMEOUT_MS = 55_000;
const GUEST_NAME = "Smoke test";
const EVENT_LINK_PATTERN = /^\/e\/([^/]+)\/?$/;
const PHOTO_ID_PATTERN = /^[0-9a-f-]{36}$/;
const UNKNOWN_EVENT_TOKEN = "00000000000000000000000000000000";
const TINY_JPEG = Uint8Array.from(
  atob(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=",
  ),
  (c) => c.charCodeAt(0),
);

export type SmokeConfig = { site: string; eventLink: string; otherEventLink?: string };
type Fetch = (request: Request) => Promise<Response>;

function makeClient(fetchFn: Fetch) {
  const cookies = new Map<string, string>();
  return async (url: string, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    if (cookies.size) headers.set("cookie", [...cookies].map(([k, v]) => `${k}=${v}`).join("; "));
    const response = await fetchFn(new Request(url, { ...init, headers, redirect: "manual" }));
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair!.indexOf("=");
      cookies.set(pair!.slice(0, at).trim(), pair!.slice(at + 1));
    }
    return response;
  };
}

function eventToken(link: string, label: string): string {
  const match = EVENT_LINK_PATTERN.exec(new URL(link).pathname);
  if (!match) throw new Error(`${label} must look like https://host/e/<token>`);
  return match[1]!;
}

function expectStatus(response: Response, status: number, what: string): void {
  if (response.status !== status) throw new Error(`${what}: expected ${status}, got ${response.status}`);
}

export async function runSmoke(config: SmokeConfig, fetchFn: Fetch = fetch): Promise<void> {
  const site = config.site.replace(/\/+$/, "");
  const token = eventToken(config.eventLink, "SMOKE_EVENT_LINK");
  const otherToken = config.otherEventLink ? eventToken(config.otherEventLink, "SMOKE_OTHER_EVENT_LINK") : UNKNOWN_EVENT_TOKEN;
  if (otherToken === token) throw new Error("SMOKE_OTHER_EVENT_LINK must be a different event");
  const eventUrl = `${site}/e/${token}`;
  const client = makeClient(fetchFn);

  const named = await client(`${eventUrl}/name`, { method: "POST", body: new URLSearchParams({ name: GUEST_NAME }) });
  expectStatus(named, 303, "submit guest name");

  const page = await client(eventUrl);
  expectStatus(page, 200, "guest page");
  const html = await page.text();
  if (!html.includes('id="add"') || !html.includes('id="pick"')) throw new Error("guest page has no upload button");

  const form = new FormData();
  form.set("original", new File([TINY_JPEG], "smoke.jpg", { type: "image/jpeg" }));
  form.set("thumb", new File([TINY_JPEG], "thumb.jpg", { type: "image/jpeg" }));
  const upload = await client(`${eventUrl}/photos`, { method: "POST", body: form });
  expectStatus(upload, 201, "upload");
  const { id } = (await upload.json()) as { id: string };
  if (!PHOTO_ID_PATTERN.test(id)) throw new Error("upload returned no photo id");

  try {
    const thumbPath = `/e/${token}/photos/${id}/thumb`;
    const grid = await (await client(eventUrl)).text();
    if (!grid.includes(`src="${thumbPath}"`)) throw new Error("uploaded photo is not in the grid");
    const thumb = await client(`${site}${thumbPath}`);
    expectStatus(thumb, 200, "thumbnail");
    if (thumb.headers.get("content-type") !== "image/jpeg" || (await thumb.arrayBuffer()).byteLength === 0) {
      throw new Error("thumbnail is not a JPEG image");
    }
    const leaked = await client(`${site}/e/${otherToken}/photos/${id}/thumb`);
    expectStatus(leaked, 404, "photo fetched with another event's link");
  } finally {
    const removed = await client(`${eventUrl}/photos/${id}/delete`, { method: "POST" });
    if (removed.status !== 204) throw new Error(`delete photo: expected 204, got ${removed.status}`);
  }
  const gone = await client(`${site}/e/${token}/photos/${id}/thumb`);
  expectStatus(gone, 404, "thumbnail after delete");
}

if (process.argv[1]?.endsWith("smoke.ts")) {
  const site = process.env.SMOKE_SITE_URL;
  const eventLink = process.env.SMOKE_EVENT_LINK;
  if (!site || !eventLink) {
    console.error("Set SMOKE_SITE_URL and SMOKE_EVENT_LINK (and optionally SMOKE_OTHER_EVENT_LINK).");
    process.exit(1);
  }
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("smoke test took too long")), SMOKE_TIMEOUT_MS));
  const otherEventLink = process.env.SMOKE_OTHER_EVENT_LINK;
  const config: SmokeConfig = otherEventLink ? { site, eventLink, otherEventLink } : { site, eventLink };
  Promise.race([runSmoke(config), timeout]).then(
    () => {
      console.log("smoke test passed");
      process.exit(0);
    },
    (err: unknown) => {
      console.error(`smoke test failed: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    },
  );
}

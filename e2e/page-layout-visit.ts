import { createHash, randomBytes, randomUUID } from "node:crypto";
import { layoutProblems } from "./page-layout";
import type { Change } from "./page-layout-changes";
import { type EventKind, newProblems, type Place, type Screen, type Visitor } from "./page-layout-rules";
import { type Browser, devices, expect, type Page } from "./test";
import { ADMIN_EMAIL, runSql, type TestServer } from "./worker";

type Size = { name: string; width: number; height: number };

// From narrow to wide, so a tab a page has scrolled into view stays there as its bar grows.
const TOUCH_SIZES: Size[] = [
  { name: "a small phone", width: 320, height: 568 },
  { name: "a phone", width: 393, height: 659 },
  { name: "a tablet", width: 768, height: 1024 },
  { name: "a phone on its side", width: 844, height: 340 },
];
export const PHONE_SIZES = TOUCH_SIZES.filter(({ name }) => name !== "a tablet");
const LAPTOP: Size[] = [{ name: "a laptop", width: 1280, height: 720 }];

const DAY_MS = 86_400_000;
const LONG_NAME = "Maximiliana Wolfeschlegelsteinhausen-Bergerdorff";
const LONG_WORD = "Rechtsschutzversicherungsgesellschaften";
const GUESTS = ["Ana", "Ben", LONG_NAME, "Zoë 🎉", "محمد", "Jo"];
const PROMPTS = ["The best outfit", "Someone laughing", "The first dance", "A selfie with the couple", "The cake", "The view"];
const SHAPES = [[1600, 1200], [1200, 1600], [1080, 1080], [2400, 1000]] as const;

type Wanted = { name?: string; plan?: string; photos?: number; mine?: number; pending?: number; held?: number; albums?: string[]; challenges?: string[]; talk?: boolean; settings?: string };

const EVENTS: Record<EventKind, Wanted> = {
  new: {},
  challenges: { plan: "guests_25", challenges: PROMPTS },
  busy: {
    plan: "guests_500",
    name: "Lena & Tom’s wedding",
    photos: 14,
    mine: 4,
    pending: 3,
    albums: ["Ceremony", "A very long album name that goes on and on for ever", "Party"],
    challenges: PROMPTS.slice(0, 4),
    talk: true,
    settings: "faces_enabled = 1, approval_required = 1, welcome_note = 'So happy you are here. Add everything you take!', welcome_signature = 'Lena and Tom'",
  },
  full: { photos: 14, mine: 1, held: 5, settings: `expires_at = ${Date.now() + 3 * DAY_MS}` },
  "long words": {
    plan: "guests_100",
    name: "Donaudampfschifffahrtsgesellschaftskapitänsgeburtstagsfeier with everyone we know",
    photos: 14,
    mine: 2,
    albums: [LONG_WORD, "🎂🎂🎂"],
    talk: true,
    settings: `welcome_note = '${LONG_WORD}undnochlängereswortohneleerzeichen', welcome_signature = '${LONG_NAME}'`,
  },
  hidden: { plan: "guests_50", photos: 12, mine: 2, settings: "reveal_mode = 'at', reveal_at = 1893456000000" },
  password: { plan: "guests_50", settings: "password_hash = 'h', password_salt = 's'" },
  "invite-only": { plan: "guests_50", settings: "invite_only = 1" },
  "just me": { plan: "guests_25", photos: 6, settings: "just_me = 1" },
};

type People = { host: string; guest: string };

function makeEvent(kind: EventKind, { host, guest }: People, server: TestServer): Place {
  const { name = `Sam’s ${kind} party`, plan = "free", photos = 0, mine = 0, pending = 0, held = 0, albums = [], challenges = [], talk = false, settings } = EVENTS[kind];
  const token = randomBytes(16).toString("hex");
  const now = Date.now();
  const thisEvent = `(SELECT id FROM events WHERE share_token = '${token}')`;
  const statements = [
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES ('${host}', '${name}', '2027-01-15', '${token}', ${now}, ${now + 300 * DAY_MS}, '${plan}')`,
    ...(settings ? [`UPDATE events SET ${settings} WHERE share_token = '${token}'`] : []),
    ...challenges.map((prompt, i) => `INSERT INTO albums (event_id, name, created_at, challenge_position) VALUES (${thisEvent}, '${prompt}', ${now}, ${i + 1})`),
    ...albums.map((album) => `INSERT INTO albums (event_id, name, created_at) VALUES (${thisEvent}, '${album}', ${now})`),
  ];
  for (let i = 0; i < photos; i++) {
    const id = randomUUID();
    const isMine = i < mine;
    const at = now - i * 400_000;
    const [width, height] = SHAPES[i % SHAPES.length]!;
    const from = isMine ? `'Me Myself', '${guest}'` : `'${GUESTS[i % GUESTS.length]}', 'guest-${i % GUESTS.length}'`;
    const isPending = i >= photos - pending;
    const isHeld = i >= photos - held;
    const albumName = albums[i % 4];
    const inAlbum = albumName ? `(SELECT id FROM albums WHERE event_id = ${thisEvent} AND name = '${albumName}')` : "NULL";
    const starredAt = talk && i < 5 ? at : "NULL";
    statements.push(
      `INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, taken_at, width, height, approved, held, starred_at, album_id) VALUES ('${id}', ${thisEvent}, ${from}, 'image/jpeg', ${at}, ${at}, ${width}, ${height}, ${isPending ? 0 : 1}, ${isHeld ? 1 : 0}, ${starredAt}, ${inAlbum})`,
    );
    if (!talk || i % 3 !== 0) continue;
    statements.push(
      `INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES ('${id}', 'guest-2', '${LONG_NAME}', ${at})`,
      `INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES ('${id}', '${LONG_NAME}', 'What a day! ${"So good. ".repeat(12)}', ${at})`,
    );
  }
  if (talk) {
    statements.push(
      `INSERT INTO guestbook (id, event_id, guest_name, body, created_at) VALUES ('${randomUUID()}', ${thisEvent}, '${LONG_NAME}', '${"We loved every minute of it. ".repeat(9)}', ${now})`,
      `INSERT INTO guestbook (id, event_id, guest_name, audio_type, duration_s, created_at) VALUES ('${randomUUID()}', ${thisEvent}, 'Ana', 'audio/mp4', 42, ${now})`,
    );
  }
  runSql(statements.join(";"), server.index);
  const [found] = JSON.parse(runSql(`SELECT id FROM events WHERE share_token = '${token}'`, server.index)) as { results: { id: number }[] }[];
  return { token, id: found!.results[0]!.id };
}

function makeCompany(host: string, server: TestServer): Place {
  const run = randomBytes(4).toString("hex");
  const name = `${LONG_WORD} ${run}`;
  const thisSite = `(SELECT id FROM sites WHERE name = '${name}')`;
  const statements = [
    `INSERT INTO sites (name, created_at) VALUES ('${name}', 0)`,
    `INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos-${run}.${LONG_WORD.toLowerCase()}.test', ${thisSite}, 1), ('spare-${run}.${LONG_WORD.toLowerCase()}.test', ${thisSite}, 0)`,
    `INSERT INTO site_members (site_id, email, created_at) VALUES (${thisSite}, '${host}', 0)`,
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, site_id) VALUES ('${host}', '${LONG_WORD}', '2027-01-15', '${randomBytes(16).toString("hex")}', 0, 1, 'guests_50', ${thisSite})`,
  ];
  runSql(statements.join(";"), server.index);
  const [found] = JSON.parse(runSql(`SELECT id FROM sites WHERE name = '${name}'`, server.index)) as { results: { id: number }[] }[];
  return { token: "", id: found!.results[0]!.id };
}

function makePlace(as: Visitor, event: EventKind | undefined, people: People, server: TestServer): Place {
  if (as === "admin") return makeCompany(people.host, server);
  return event ? makeEvent(event, people, server) : { token: "", id: 0 };
}

type Visit = { place: Place; open: (sizes: Size[]) => Promise<Page> };

// An event of its own, and pages for one visitor to it. Its photos all look the same, because only their sizes matter here.
function visit(browser: Browser, { as, event }: { as: Visitor; event?: EventKind }, server: TestServer): Visit {
  const people = { host: `layout-${randomBytes(6).toString("hex")}@example.com`, guest: randomUUID() };
  const place = makePlace(as, event, people, server);
  const cookies: Record<string, string> = {};
  if (as === "guest") Object.assign(cookies, { guest_name: "Me%20Myself", [`guest_id_${place.token}`]: people.guest, [`guest_event_${place.id}`]: people.guest });
  if (as === "host" || as === "admin") {
    const email = as === "admin" ? ADMIN_EMAIL : people.host;
    const session = randomBytes(32).toString("hex");
    runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(session).digest("hex")}', '${email}', ${Date.now() + DAY_MS})`, server.index);
    Object.assign(cookies, { session, guest_name: "Sam" });
  }
  const open = async (sizes: Size[]) => {
    // Any other size is on the device its spec uses.
    const laptop = sizes === LAPTOP ? { isMobile: false, hasTouch: false, userAgent: devices["Desktop Chrome"].userAgent } : {};
    const context = await browser.newContext({ ...laptop, viewport: sizes[0]! });
    await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: server.url })));
    await context.route(/\/photos\/[0-9a-f-]{36}\/(thumb|display|original)/, (route) => route.fulfill({ contentType: "image/jpeg", path: "e2e/photos/plain.jpg" }));
    return context.newPage();
  };
  return { place, open };
}

async function openScreen(page: Page, { path, shows, status = 200, landsOn = path }: Screen, place: Place): Promise<void> {
  const address = path(place);
  const response = await page.goto(address);
  expect(response?.status(), address).toBe(status);
  expect(new URL(page.url()).pathname).toBe(landsOn(place).split("?")[0]);
  await expect(page.locator(shows).first()).toBeVisible();
}

type Check = { name: string; sizes: Size[]; press?: ((page: Page) => Promise<void>) | undefined };

// Measures the page as it is now, at each size.
async function expectGoodLayout(page: Page, { name, sizes, press }: Check): Promise<void> {
  const problems: string[] = [];
  for (const { name: device, width, height } of sizes) {
    await page.setViewportSize({ width, height });
    await press?.(page);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    const found = await page.evaluate(layoutProblems);
    problems.push(...newProblems(name, found).map((problem) => `on ${device}, ${problem}`));
  }
  expect(problems, name).toEqual([]);
}

export async function checkScreen(browser: Browser, screen: Screen, server: TestServer, devicesToCheck = [TOUCH_SIZES, LAPTOP]): Promise<void> {
  const { place, open } = visit(browser, screen, server);
  for (const sizes of devicesToCheck) {
    const page = await open(sizes);
    await openScreen(page, screen, place);
    await expectGoodLayout(page, { name: screen.name, sizes });
  }
}

export async function checkChange(browser: Browser, { name, as, event, under, make, press }: Change, server: TestServer, devicesToCheck = [TOUCH_SIZES, LAPTOP]): Promise<void> {
  for (const sizes of devicesToCheck) {
    const { place, open } = visit(browser, { as, event }, server);
    const page = await open(sizes);
    // An iPhone offers its home screen after a first photo, in a sheet that would hide the page.
    await page.addInitScript((key) => localStorage.setItem(key, "1"), `install-offered-${place.token}`);
    await page.goto(`/e/${place.token}${under ? `/${under}` : ""}`);
    await make?.(page);
    await expectGoodLayout(page, { name, sizes, press });
  }
}

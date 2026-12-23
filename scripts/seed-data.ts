export const SEED_HOST = "seed-host@example.com";
export const SEED_LOGIN_TOKEN_TTL_MS = 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const PHOTO_BASE_TIME = Date.UTC(2026, 11, 5, 14, 0);
const GUESTS = ["Ana", "Ben", "Chloe Martin", "Jack", "Maximiliana Wolfeschlegelsteinhausen-Bergerdorff", "Zoë"];
// Four stretches of one day, so the made album has chapters: the photo each starts at, the minutes after two o'clock and the seconds between photos.
const STRETCHES = [
  { from: 37, minute: 510, every: 240 },
  { from: 21, minute: 300, every: 180 },
  { from: 9, minute: 130, every: 240 },
  { from: 1, minute: 0, every: 420 },
];
const SAME_MOMENT = [24, 25, 26, 27];
const BURST = [40, 41, 42, 43];
const SIZES = { landscape: [1200, 900], portrait: [900, 1200], square: [1080, 1080] } as const;
const SHAPES = ["landscape", "portrait", "square"] as const;

export type PhotoShape = (typeof SHAPES)[number];
export type SeedPhoto = { key: string; number: number; shape: PhotoShape; hue: number };
export type SeedEvent = { name: string; token: string; guestPath: string };
export type Seed = { sql: string; photos: SeedPhoto[]; events: SeedEvent[] };

type EventSpec = {
  id: number;
  name: string;
  photos: number;
  expiresInDays: number;
  welcomeNote?: string;
  albums?: string[];
  pendingPhotos?: number;
  approvalRequired?: boolean;
  justMe?: boolean;
  social?: boolean;
};

const EVENTS: EventSpec[] = [
  {
    id: 9001,
    name: "Lena & Tom's wedding",
    photos: 48,
    expiresInDays: 80,
    welcomeNote: "Thanks for coming! Add every photo you took, blurry ones too. We'll pick favourites for the Highlights tab after the weekend.",
    albums: ["Ceremony", "Dinner", "The dance floor that went on until three in the morning"],
    social: true,
  },
  { id: 9002, name: "Empty birthday", photos: 0, expiresInDays: 60 },
  {
    id: 9003,
    name: "A very long event name that keeps going so we can see how the header copes on a small phone",
    photos: 9,
    expiresInDays: 40,
    approvalRequired: true,
    pendingPhotos: 3,
  },
  { id: 9004, name: "Just me: holiday", photos: 6, expiresInDays: 70, justMe: true },
  { id: 9005, name: "Expiring soon", photos: 5, expiresInDays: 2 },
];

const COMMENTS = [
  "So good!",
  "Who took this one? Love it",
  "Can you send me the full size? https://example.com/a/really/long/link/that/should/not/break/the/layout/at/all",
  "😂😂😂",
];

function takenAt(n: number): number {
  const stretch = STRETCHES.find((it) => n >= it.from)!;
  const at = (k: number) => PHOTO_BASE_TIME + stretch.minute * 60_000 + (k - stretch.from) * stretch.every * 1000;
  if (SAME_MOMENT.includes(n)) return at(SAME_MOMENT[0]!) + (n - SAME_MOMENT[0]!) * 12_000;
  if (BURST.includes(n)) return at(BURST[0]!) + (n - BURST[0]!) * 4_000;
  return at(n);
}

function guestOf(spec: EventSpec, n: number): string {
  if (spec.justMe) return "Host";
  return BURST.includes(n) ? "Ben" : GUESTS[n % GUESTS.length]!;
}

function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function shareToken(eventId: number): string {
  return `5eed${eventId}`.padEnd(32, "0");
}

function photoId(eventId: number, n: number): string {
  return `00000000-0000-4000-8000-${String(eventId).padStart(6, "0")}${String(n).padStart(6, "0")}`;
}

function eventSql(spec: EventSpec, now: number): string[] {
  const rows: string[] = [];
  const createdAt = PHOTO_BASE_TIME - DAY_MS;
  const expiresAt = now + spec.expiresInDays * DAY_MS;
  const coverId = spec.photos > 0 ? sqlText(photoId(spec.id, 1)) : "NULL";
  const note = spec.welcomeNote ? sqlText(spec.welcomeNote) : "NULL";
  rows.push(
    `INSERT INTO events (id, host_email, name, event_date, share_token, created_at, expires_at, cover_photo_id, welcome_note, approval_required, just_me) VALUES (${spec.id}, ${sqlText(SEED_HOST)}, ${sqlText(spec.name)}, '2026-12-05', ${sqlText(shareToken(spec.id))}, ${createdAt}, ${expiresAt}, ${coverId}, ${note}, ${spec.approvalRequired ? 1 : 0}, ${spec.justMe ? 1 : 0});`,
  );
  const albums = spec.albums ?? [];
  albums.forEach((name, i) => {
    rows.push(`INSERT INTO albums (id, event_id, name, created_at) VALUES (${spec.id * 10 + i}, ${spec.id}, ${sqlText(name)}, ${createdAt});`);
  });
  const pendingFrom = spec.photos - (spec.pendingPhotos ?? 0);
  for (let n = 1; n <= spec.photos; n++) {
    const id = photoId(spec.id, n);
    const guest = guestOf(spec, n);
    const [width, height] = SIZES[SHAPES[n % SHAPES.length]!];
    const albumId = albums.length > 0 && n % 4 !== 0 ? spec.id * 10 + (n % albums.length) : "NULL";
    const starredAt = spec.social && n % 7 === 0 ? PHOTO_BASE_TIME : "NULL";
    const approved = n <= pendingFrom ? 1 : 0;
    rows.push(
      `INSERT INTO photos (id, event_id, guest_name, content_type, created_at, album_id, starred_at, width, height, taken_at, approved) VALUES (${sqlText(id)}, ${spec.id}, ${sqlText(guest)}, 'image/png', ${PHOTO_BASE_TIME + n * 60_000}, ${albumId}, ${starredAt}, ${width}, ${height}, ${takenAt(n)}, ${approved});`,
    );
    if (!spec.social) continue;
    for (let g = 0; g < n % 5; g++) {
      rows.push(`INSERT INTO likes (photo_id, guest_name, created_at) VALUES (${sqlText(id)}, ${sqlText(GUESTS[g]!)}, ${PHOTO_BASE_TIME});`);
    }
    if (n % 3 === 0) {
      COMMENTS.slice(0, (n % 4) + 1).forEach((body, c) => {
        rows.push(`INSERT INTO comments (photo_id, guest_name, body, created_at) VALUES (${sqlText(id)}, ${sqlText(GUESTS[(n + c) % GUESTS.length]!)}, ${sqlText(body)}, ${PHOTO_BASE_TIME + c * 60_000});`);
      });
    }
  }
  return rows;
}

function cleanupSql(): string[] {
  const ids = EVENTS.map((e) => e.id).join(", ");
  const seedPhotos = `SELECT id FROM photos WHERE event_id IN (${ids})`;
  return [
    `DELETE FROM likes WHERE photo_id IN (${seedPhotos});`,
    `DELETE FROM comments WHERE photo_id IN (${seedPhotos});`,
    `DELETE FROM photos WHERE event_id IN (${ids});`,
    `DELETE FROM albums WHERE event_id IN (${ids});`,
    `DELETE FROM guest_opens WHERE event_id IN (${ids});`,
    `DELETE FROM face_optins WHERE event_id IN (${ids});`,
    `DELETE FROM digest_subscribers WHERE event_id IN (${ids});`,
    `DELETE FROM invites WHERE event_id IN (${ids});`,
    `DELETE FROM upload_failures WHERE event_id IN (${ids});`,
    `DELETE FROM events WHERE id IN (${ids});`,
    `DELETE FROM login_tokens WHERE email = ${sqlText(SEED_HOST)};`,
  ];
}

export function buildSeed(now: number, loginTokenHash: string): Seed {
  const rows = cleanupSql();
  for (const spec of EVENTS) rows.push(...eventSql(spec, now));
  rows.push(`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (${sqlText(loginTokenHash)}, ${sqlText(SEED_HOST)}, ${now + SEED_LOGIN_TOKEN_TTL_MS});`);

  const photos: SeedPhoto[] = [];
  for (const spec of EVENTS) {
    for (let n = 1; n <= spec.photos; n++) {
      photos.push({ key: `events/${spec.id}/${photoId(spec.id, n)}`, number: n, shape: SHAPES[n % SHAPES.length]!, hue: (n * 47 + spec.id) % 360 });
    }
  }
  const events = EVENTS.map((spec) => ({ name: spec.name, token: shareToken(spec.id), guestPath: `/e/${shareToken(spec.id)}` }));
  return { sql: rows.join("\n"), photos, events };
}

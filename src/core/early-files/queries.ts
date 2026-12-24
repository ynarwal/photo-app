// Which event a link belongs to never changes, so this is safe to keep between requests. Whether a visitor may see it is checked every time.
const EVENT_IDS = new Map<string, number>();
const REMEMBERED_EVENTS = 1000;

type StoredFile = R2ObjectBody | R2Object;
type EarlyFile = { key: string; file: Promise<StoredFile | null> };
const EARLY_FILES = new WeakMap<Env, EarlyFile>();

export function rememberEventId(token: string, eventId: number): void {
  if (EVENT_IDS.has(token)) return;
  const oldest = EVENT_IDS.size >= REMEMBERED_EVENTS ? EVENT_IDS.keys().next().value : undefined;
  if (oldest !== undefined) EVENT_IDS.delete(oldest);
  EVENT_IDS.set(token, eventId);
}

// Asks storage for the file while the database checks who may see it. takeEarlyFile hands it over after that check, and dropEarlyFile throws it away otherwise.
export function startEarlyFile(env: Env, token: string, photoId: string, kind: string, onlyIf: Headers): void {
  const eventId = EVENT_IDS.get(token);
  if (eventId === undefined) return;
  const key = `events/${eventId}/${photoId}/${kind}`;
  EARLY_FILES.set(env, { key, file: env.PHOTOS.get(key, { onlyIf }).catch(() => null) });
}

// Null when it wasn't fetched early or wasn't there yet. The caller then asks again, because a photo's row can arrive just after its file was looked for.
export async function takeEarlyFile(env: Env, key: string): Promise<StoredFile | null> {
  const early = EARLY_FILES.get(env);
  if (early?.key !== key) return null;
  EARLY_FILES.delete(env);
  return early.file;
}

// Null when there is nothing left to throw away.
export function dropEarlyFile(env: Env): Promise<void> | null {
  const early = EARLY_FILES.get(env);
  EARLY_FILES.delete(env);
  return early ? cancelFile(early.file) : null;
}

async function cancelFile(asked: Promise<StoredFile | null>): Promise<void> {
  const file = await asked;
  if (file && "body" in file) await file.body.cancel();
}

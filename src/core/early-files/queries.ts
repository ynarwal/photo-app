import { seenEvent } from "../early-reads";

type StoredFile = R2ObjectBody | R2Object;
type EarlyFile = { key: string; file: Promise<StoredFile | null> };
const EARLY_FILES = new WeakMap<Env, EarlyFile>();

// Asks storage for the file while the database checks who may see it. takeEarlyFile hands it over after that check, and dropEarlyFile throws it away otherwise.
export function startEarlyFile(env: Env, token: string, photoId: string, kind: string, onlyIf: Headers): void {
  const eventId = seenEvent(token)?.id;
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

export async function dropEarlyFile(env: Env): Promise<void> {
  const early = EARLY_FILES.get(env);
  if (!early) return;
  EARLY_FILES.delete(env);
  const file = await early.file;
  if (file && "body" in file) await file.body.cancel();
}

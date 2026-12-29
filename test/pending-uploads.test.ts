import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { clearPendingUploads, findPendingUpload, uploadedFiles } from "../src/features/photo-files/pending/queries";
import { photoKeys } from "../src/features/photo-files/queries";

const EVENT_ID = 7;
const GUEST = "guest-a";
const HOUR_MS = 60 * 60 * 1000;
const ALL_FILES = ["original", "thumb", "display"] as const;

async function insertPending(columns: Record<string, string>) {
  const values = { id: "'up-1'", event_id: String(EVENT_ID), guest_id: `'${GUEST}'`, content_type: "'image/jpeg'", width: "640", height: "480", created_at: String(Date.now()), ...columns };
  await env.DB.prepare(`INSERT INTO pending_uploads (${Object.keys(values).join(", ")}) VALUES (${Object.values(values).join(", ")})`).run();
}

async function putFiles(id: string, kinds: readonly (typeof ALL_FILES)[number][], bytes: Uint8Array) {
  const keys = photoKeys(EVENT_ID, id);
  await Promise.all(kinds.map((kind) => env.PHOTOS.put(keys[kind], bytes)));
}

describe("reading a held upload", () => {
  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM pending_uploads").run();
  });

  it("keeps its numbers and turns a size that isn't a number into nothing", async () => {
    await insertPending({ width: "'wide'", height: "480", album_id: "3", taken_at: "1700", latitude: "51.5", longitude: "-0.1" });
    const upload = await findPendingUpload(env, EVENT_ID, "up-1", GUEST, 0);
    expect(upload).toEqual({ id: "up-1", event_id: EVENT_ID, guest_id: GUEST, content_type: "image/jpeg", album_id: 3, width: null, height: 480, taken_at: 1700, latitude: 51.5, longitude: -0.1 });
  });

  it.each([
    ["id", "X'01'"],
    ["event_id", "'seven'"],
    ["guest_id", "X'02'"],
    ["content_type", "X'03'"],
  ])("refuses a row whose %s has the wrong type", async (column, value) => {
    await insertPending({ [column]: value });
    await expect(clearPendingUploads(env, Date.now() + HOUR_MS)).rejects.toThrow("A pending upload has a column of the wrong type");
  });
});

describe("the files of a direct upload", () => {
  it("measures each file whole but reads only its opening", async () => {
    const bytes = new Uint8Array(500).map((_, index) => index % 256);
    await putFiles("up-2", ALL_FILES, bytes);
    const files = await uploadedFiles(env, EVENT_ID, "up-2");
    expect(files?.sizes).toEqual({ original: 500, thumb: 500, display: 500 });
    expect(files?.openings.original).toEqual(bytes.slice(0, 64));
    expect(files?.openings.thumb).toEqual(bytes.slice(0, 64));
    expect(files?.openings.display).toEqual(bytes.slice(0, 64));
    expect(new Uint8Array(await new Response(files?.original).arrayBuffer())).toEqual(bytes);
  });

  it.each(ALL_FILES)("are missing while the %s is missing", async (missing) => {
    const id = `up-without-${missing}`;
    await putFiles(id, ALL_FILES.filter((kind) => kind !== missing), new Uint8Array([1, 2, 3]));
    expect(await uploadedFiles(env, EVENT_ID, id)).toBeNull();
  });
});

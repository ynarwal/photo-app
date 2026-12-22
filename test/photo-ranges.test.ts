import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";

const TOKEN = "4a".repeat(16);
const PHOTO_ID = "44444444-aaaa-4444-aaaa-444444444444";
const EMPTY_PHOTO_ID = "44444444-bbbb-4444-bbbb-444444444444";
const BYTES = "0123456789";

function getOriginal(headers: Record<string, string>, id = PHOTO_ID, query = "") {
  return exports.default.fetch(`https://example.com/e/${TOKEN}/photos/${id}/original${query}`, { headers });
}

beforeAll(async () => {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('ranges@example.com', 'Ranges', '2026-06-01', ?, ?) RETURNING id")
    .bind(TOKEN, Date.now())
    .first<{ id: number }>();
  for (const [id, body] of [[PHOTO_ID, BYTES], [EMPTY_PHOTO_ID, ""]] as const) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Zoe', 'image/png', ?)").bind(id, event!.id, Date.now()).run();
    await env.PHOTOS.put(`events/${event!.id}/${id}/original`, body);
  }
});

describe("asking for part of a photo", () => {
  it.each([
    ["a closed range", "bytes=2-4", "234", "bytes 2-4/10"],
    ["an open range", "bytes=7-", "789", "bytes 7-9/10"],
    ["a range past the end", "bytes=7-99", "789", "bytes 7-9/10"],
    ["the last bytes", "bytes=-3", "789", "bytes 7-9/10"],
    ["more last bytes than there are", "bytes=-99", BYTES, "bytes 0-9/10"],
  ])("answers %s with 206", async (_, range, expected, contentRange) => {
    const part = await getOriginal({ range });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(contentRange);
    expect(part.headers.get("content-length")).toBe(String(expected.length));
    expect(await part.text()).toBe(expected);
  });

  it.each([
    ["one that starts past the end", "bytes=10-"],
    ["one that runs backwards", "bytes=5-2"],
    ["the last zero bytes", "bytes=-0"],
  ])("refuses %s with 416 and the photo's size", async (_, range) => {
    const refused = await getOriginal({ range });
    expect(refused.status).toBe(416);
    expect(refused.headers.get("content-range")).toBe("bytes */10");
  });

  it("refuses the last bytes of an empty file", async () => {
    expect((await getOriginal({ range: "bytes=-5" }, EMPTY_PHOTO_ID)).status).toBe(416);
  });

  it.each(["bytes=-", "bytes=0-1,4-5", "items=0-1", "nonsense"])("sends the whole photo for a range it can't read: %s", async (range) => {
    const whole = await getOriginal({ range });
    expect(whole.status).toBe(200);
    expect(await whole.text()).toBe(BYTES);
  });

  it("keeps the save name on a partial download", async () => {
    const part = await getOriginal({ range: "bytes=0-1" }, PHOTO_ID, "?download");
    expect(part.status).toBe(206);
    expect(part.headers.get("content-disposition")).toContain('filename="ranges-44444444.png"');
    await part.text();
  });

  it("answers 304 when the browser already has the photo", async () => {
    const first = await getOriginal({});
    await first.text();
    const repeat = await getOriginal({ range: "bytes=0-1", "if-none-match": first.headers.get("etag")! });
    expect(repeat.status).toBe(304);
    expect(await repeat.text()).toBe("");
  });
});

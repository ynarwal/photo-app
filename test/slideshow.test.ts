import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import qrcode from "qrcode-generator";
import { describe, expect, it } from "vitest";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";

async function addEvent(token: string, name: string) {
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", name, "2026-06-01", token, Date.now())
    .run();
}

let uploadCount = 0;
async function upload(token: string) {
  const body = new FormData();
  body.append("original", new File([imageBytes("image/jpeg", [++uploadCount])], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageBytes("image/jpeg", [1])], "t.jpg", { type: "image/jpeg" }));
  await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Cleo; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
}

async function photoIds(token: string): Promise<string[]> {
  const response = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`);
  return ((await response.json()) as { ids: string[] }).ids;
}

describe("slideshow photos after a given photo", () => {
  it("lists only newer photos, all of them for an unknown id, and still hides unapproved ones", async () => {
    const token = "d4".repeat(16);
    await addEvent(token, "After");
    await upload(token);
    await upload(token);
    await upload(token);
    const all = await photoIds(token);
    expect(all).toHaveLength(3);
    const after = async (id: string) => ((await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos?after=${id}`)).json()) as { ids: string[] }).ids;
    expect(await after(all[0]!)).toEqual([all[1], all[2]]);
    expect(await after(all[2]!)).toEqual([]);
    expect(await after("missing")).toEqual(all);
    await env.DB.prepare("UPDATE photos SET approved = 0 WHERE id = ?").bind(all[2]).run();
    expect(await after(all[0]!)).toEqual([all[1]]);
  });

  it("says where the list starts, or nothing when that photo is gone and every photo comes back", async () => {
    const token = crypto.randomUUID().replaceAll("-", "");
    await addEvent(token, "Start");
    await upload(token);
    const [id] = await photoIds(token);
    const startOf = async (after: string) => ((await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos?after=${after}`)).json()) as { after: string }).after;
    expect(await startOf(id!)).toBe(id);
    expect(await startOf("deleted")).toBe("");
  });
});

describe("slideshow highlights", () => {
  it("lists the starred photos and offers the Highlights only button", async () => {
    const token = "d6".repeat(16);
    await addEvent(token, "Stars");
    await upload(token);
    await upload(token);
    const all = await photoIds(token);
    await env.DB.prepare("UPDATE photos SET starred_at = ? WHERE id = ?").bind(Date.now(), all[1]).run();
    const feed = (await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`)).json()) as { starred: string[] };
    expect(feed.starred).toEqual([all[1]]);
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).text();
    expect(page).toContain("Highlights only: off");
  });
});

describe("slideshow photos after a given photo before the reveal", () => {
  it("shows a guest without access only their own photos", async () => {
    const token = "d5".repeat(16);
    await addEvent(token, "Surprise");
    await env.DB.prepare("UPDATE events SET reveal_mode = 'at', reveal_at = ? WHERE share_token = ?").bind(Date.now() + 3600_000, token).run();
    const annCookie = `guest_name=Ann; ${await signedGuestCookie(token, "aaaaaaaa-1111-1111-1111-111111111111")}`;
    const bobCookie = `guest_name=Bob; ${await signedGuestCookie(token, "bbbbbbbb-2222-2222-2222-222222222222")}`;
    const send = async (cookie: string, byte: number) => {
      const body = new FormData();
      body.append("original", new File([imageBytes("image/jpeg", [byte])], "a.jpg", { type: "image/jpeg" }));
      body.append("thumb", new File([imageBytes("image/jpeg", [1])], "t.jpg", { type: "image/jpeg" }));
      const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } });
      return ((await res.json()) as { id: string }).id;
    };
    const annFirst = await send(annCookie, 71);
    const annSecond = await send(annCookie, 72);
    const bobPhoto = await send(bobCookie, 73);
    const after = async (cookie: string) => {
      const res = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos?after=${annFirst}`, { headers: { cookie } });
      return ((await res.json()) as { ids: string[] }).ids;
    };
    expect(await after(bobCookie)).toEqual([bobPhoto]);
    expect(await after(annCookie)).toEqual([annSecond]);
  });
});

describe("slideshow", () => {
  it("serves the page without asking for a name", async () => {
    const token = "c3".repeat(16);
    await addEvent(token, "Show");
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Waiting for photos");
  });

  it("shows the event name and a QR code for the current link", async () => {
    const token = "a1".repeat(16);
    const newToken = "b2".repeat(16);
    await addEvent(token, "Cleo & Max");
    const qrFor = (t: string) => {
      const qr = qrcode(0, "M");
      qr.addData(`http://localhost:8787/e/${t}`);
      qr.make();
      return qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
    };
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).text();
    expect(page).toContain("Cleo &#38; Max");
    expect(page).toContain("Scan to add your photos");
    expect(page).toContain(qrFor(token));
    expect(page).toContain('<div id="card" hidden>');
    expect(page.split(qrFor(token)).length - 1).toBe(3);
    expect(page).toContain("Be the first to add a photo");

    await env.DB.prepare("UPDATE events SET share_token = ? WHERE share_token = ?").bind(newToken, token).run();
    const after = await (await exports.default.fetch(`${ORIGIN}/e/${newToken}/slideshow`)).text();
    expect(after).toContain(qrFor(newToken));
    expect(after).not.toContain(qrFor(token));
  });

  it("names each photo's uploader and the event page has a new photos button", async () => {
    const token = "a7".repeat(16);
    await addEvent(token, "Names");
    await upload(token);
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`);
    const body = (await response.json()) as { ids: string[]; photos: { id: string; name: string; album: string }[] };
    expect(body.photos).toEqual([{ id: body.ids[0], name: "Cleo", album: "", at: expect.any(Number) }]);
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Cleo" } })).text();
    expect(page).toContain('id="new-photos"');
  });

  it("tags a photo uploaded into an album with that album's id", async () => {
    const token = "b8".repeat(16);
    await addEvent(token, "Tagged");
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?) RETURNING id")
      .bind(event!.id, "Ceremony", Date.now())
      .first<{ id: number }>();
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", [++uploadCount])], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageBytes("image/jpeg", [1])], "t.jpg", { type: "image/jpeg" }));
    body.append("album", String(album!.id));
    await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Cleo; ${await signedGuestCookie(token, crypto.randomUUID())}` } });
    const response = await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`);
    const photos = ((await response.json()) as { photos: { album: string }[] }).photos;
    expect(photos.map((p) => p.album)).toEqual([String(album!.id)]);
  });

  it("lists only this event's photos", async () => {
    const a = "7e".repeat(16);
    const b = "e5".repeat(16);
    await addEvent(a, "A");
    await addEvent(b, "B");
    await upload(a);
    await upload(a);
    await upload(b);
    const rows = await env.DB.prepare("SELECT id FROM photos WHERE event_id = (SELECT id FROM events WHERE share_token = ?)")
      .bind(a)
      .all<{ id: string }>();
    const ids = await photoIds(a);
    expect(ids).toHaveLength(2);
    expect([...ids].sort()).toEqual(rows.results.map((r) => r.id).sort());
    expect(await photoIds(b)).toHaveLength(1);
  });

  it("is 404 for an unknown link", async () => {
    const token = "f6".repeat(16);
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`)).status).toBe(404);
  });
});

describe("slideshow album picker", () => {
  it("lists the event's albums, and only when it has some", async () => {
    const token = "9a".repeat(16);
    await addEvent(token, "Albums");
    const bare = await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).text();
    expect(bare).not.toContain('id="album"');
    const event = await env.DB.prepare("SELECT id FROM events WHERE share_token = ?").bind(token).first<{ id: number }>();
    await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, ?, ?)").bind(event!.id, "First dance", Date.now()).run();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).text();
    expect(page).toContain('id="album"');
    expect(page).toContain("First dance");
  });
});

describe("client scripts", () => {
  it("serves the slideshow script from a hashed, immutable URL and 404s an unknown hash", async () => {
    const token = "3c".repeat(16);
    await addEvent(token, "Scripts");
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}/slideshow`)).text();
    const src = /<script type="module" src="([^"]+)"/.exec(page)![1]!;
    expect(page).not.toContain("setInterval");

    const script = await exports.default.fetch(`${ORIGIN}${src}`);
    expect(script.status).toBe(200);
    expect(script.headers.get("content-type")).toContain("javascript");
    expect(script.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");

    const unknown = await exports.default.fetch(`${ORIGIN}/assets/slideshow.${"0".repeat(16)}.js`);
    expect(unknown.status).toBe(404);
  });
});

describe("slideshow photos ETag", () => {
  const feed = (token: string, etag?: string) => exports.default.fetch(`${ORIGIN}/e/${token}/slideshow/photos`, { headers: etag ? { "if-none-match": etag } : {} });

  it("answers 304 while nothing changed, and 200 after an upload, a delete or a reveal change", async () => {
    const token = "4e".repeat(16);
    await addEvent(token, "Etag");
    await upload(token);
    const first = await feed(token);
    const etag = first.headers.get("etag")!;
    expect(etag).toBeTruthy();
    await first.text();

    const same = await feed(token, etag);
    expect(same.status).toBe(304);
    expect(await same.text()).toBe("");

    await upload(token);
    const afterUpload = await feed(token, etag);
    expect(afterUpload.status).toBe(200);
    const uploadTag = afterUpload.headers.get("etag")!;
    expect(uploadTag).not.toBe(etag);
    await afterUpload.text();
    expect((await feed(token, uploadTag)).status).toBe(304);

    const ids = await photoIds(token);
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(ids[1]).run();
    const afterDelete = await feed(token, uploadTag);
    expect(afterDelete.status).toBe(200);
    const deleteTag = afterDelete.headers.get("etag")!;
    await afterDelete.text();

    await env.DB.prepare("UPDATE events SET reveal_mode = 'never' WHERE share_token = ?").bind(token).run();
    const afterReveal = await feed(token, deleteTag);
    expect(afterReveal.status).toBe(200);
    await afterReveal.text();
  });
});

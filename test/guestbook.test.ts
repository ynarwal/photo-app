import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { app, runExpiry } from "../src/index";
import { findEvent } from "../src/core/queries";
import { guestbook } from "../src/features/guestbook";

const ORIGIN = "https://example.com";
const HOST = "gb-host@example.com";
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const MP4 = new Uint8Array([0, 0, 0, 0x18, ...new TextEncoder().encode("ftypM4A "), 9, 9]);
let tokenCount = 0;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hostCookie() {
  const token = `tok-gb-${++tokenCount}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), HOST, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeEvent(options: { justMe?: boolean; expiresAt?: number } = {}) {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, just_me) VALUES (?, 'Guestbook party', '2026-06-01', ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, token, Date.now(), options.expiresAt ?? Date.now() + 90 * 86400_000, options.justMe ? 1 : 0)
    .first<{ id: number }>();
  return { id: row!.id, token };
}

async function guestbookSection(token: string, isHost: boolean) {
  const event = await findEvent(token, env);
  return String(guestbook.eventPage?.section?.(event!, isHost) ?? "");
}

function postNote(token: string, body: unknown, cookie = "guest_name=Ann") {
  return exports.default.fetch(`${ORIGIN}/e/${token}/guestbook`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ body }),
  });
}

function postVoice(token: string, bytes: Uint8Array, type: string, duration = "12", cookie = "guest_name=Ann") {
  return exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/voice?duration=${duration}`, {
    method: "POST",
    headers: { cookie, "content-type": type },
    body: bytes,
  });
}

async function list(token: string) {
  const res = await exports.default.fetch(`${ORIGIN}/e/${token}/guestbook`, { headers: { cookie: "guest_name=Bob" } });
  expect(res.status).toBe(200);
  return ((await res.json()) as { messages: { id: string; kind: string; guest_name: string; body?: string; duration_s?: number }[] }).messages;
}

describe("guestbook notes", () => {
  it("stores a trimmed note under the guest's name and lists newest first", async () => {
    const { token } = await makeEvent();
    const first = await postNote(token, "  Congratulations!  ");
    expect(first.status).toBe(201);
    await postNote(token, "Second note", "guest_name=Cleo");
    const messages = await list(token);
    expect(messages.map((m) => [m.guest_name, m.kind, m.body])).toEqual([
      ["Cleo", "note", "Second note"],
      ["Ann", "note", "Congratulations!"],
    ]);
  });

  it("shows the note count on the Guestbook tab", async () => {
    const { token } = await makeEvent();
    await postNote(token, "One");
    await postNote(token, "Two");
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Bob" } });
    expect(await res.text()).toMatch(/id="guestbook-tab-count" class="tab-count">2</);
  });

  it("keeps a note and answers 201 when a reaction to it throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, token } = await makeEvent();
    const claimsFail = new Proxy(env.DB, {
      get(target, property) {
        const prepare = (sql: string) => {
          if (sql.includes("limit_emailed")) throw new Error("claim failed");
          return target.prepare(sql);
        };
        if (property === "prepare") return prepare;
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const request = new Request(`${ORIGIN}/e/${token}/guestbook`, {
      method: "POST",
      headers: { cookie: "guest_name=Ann", "content-type": "application/json" },
      body: JSON.stringify({ body: "Still here" }),
    });
    const ctx = createExecutionContext();
    const response = await app.fetch(request, { ...env, DB: claimsFail }, ctx);
    await waitOnExecutionContext(ctx);
    expect(response.status).toBe(201);
    const notes = await env.DB.prepare("SELECT body FROM guestbook WHERE event_id = ?").bind(id).all<{ body: string }>();
    expect(notes.results).toEqual([{ body: "Still here" }]);
    expect(log).toHaveBeenCalledWith("reaction guestContributed failed: claim failed");
    log.mockRestore();
  });

  it("signs the host's note as Host", async () => {
    const { token } = await makeEvent();
    expect((await postNote(token, "Thanks for coming", await hostCookie())).status).toBe(201);
    expect((await list(token))[0]!.guest_name).toBe("Host");
  });

  it("rejects empty, too long and nameless notes, and every note on a just-me event", async () => {
    const { token } = await makeEvent();
    expect((await postNote(token, "   ")).status).toBe(400);
    expect((await postNote(token, 42)).status).toBe(400);
    expect((await postNote(token, "x".repeat(1001))).status).toBe(400);
    expect((await postNote(token, "x".repeat(1000))).status).toBe(201);
    expect((await postNote(token, "hello", "")).status).toBe(403);
    const justMe = await makeEvent({ justMe: true });
    expect((await postNote(justMe.token, "hello")).status).toBe(403);
    expect(await list(justMe.token)).toEqual([]);
    expect((await postNote(justMe.token, "hello", await hostCookie())).status).toBe(403);
  });
});

describe("guestbook voice messages", () => {
  it("stores the recording in the photos bucket and serves it to the event", async () => {
    const { id, token } = await makeEvent();
    const res = await postVoice(token, WEBM, "audio/webm;codecs=opus");
    expect(res.status).toBe(201);
    const message = (await res.json()) as { id: string; audio_type: string; duration_s: number };
    expect(message).toMatchObject({ audio_type: "audio/webm", duration_s: 12 });
    expect(await env.PHOTOS.head(`events/${id}/guestbook/${message.id}`)).not.toBeNull();
    expect((await list(token))[0]).toMatchObject({ id: message.id, kind: "voice", duration_s: 12 });

    const audio = await exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/${message.id}/audio`);
    expect(audio.status).toBe(200);
    expect(audio.headers.get("content-type")).toBe("audio/webm");
    expect(audio.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(WEBM);
  });

  it("answers byte ranges so iPhones can play it", async () => {
    const { token } = await makeEvent();
    const message = (await (await postVoice(token, MP4, "audio/mp4")).json()) as { id: string };
    const audio = await exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/${message.id}/audio`, { headers: { range: "bytes=0-1" } });
    expect(audio.status).toBe(206);
    expect(audio.headers.get("content-range")).toBe(`bytes 0-1/${MP4.byteLength}`);
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(MP4.subarray(0, 2));
  });

  it("rejects other types, fake audio, bad durations and oversized recordings", async () => {
    const { token } = await makeEvent();
    expect((await postVoice(token, WEBM, "text/html")).status).toBe(415);
    expect((await postVoice(token, new TextEncoder().encode("<html>"), "audio/webm")).status).toBe(415);
    expect((await postVoice(token, MP4, "audio/webm")).status).toBe(415);
    expect((await postVoice(token, new Uint8Array(), "audio/webm")).status).toBe(400);
    for (const duration of ["0", "61", "abc", ""]) expect((await postVoice(token, WEBM, "audio/webm", duration)).status, duration).toBe(400);
    const huge = new Uint8Array(4 * 1024 * 1024 + 1);
    huge.set(WEBM);
    expect((await postVoice(token, huge, "audio/webm")).status).toBe(413);
    expect((await postVoice(token, WEBM, "audio/webm", "12", "")).status).toBe(403);
    expect(await list(token)).toEqual([]);
  });
});

describe("deleting guestbook messages", () => {
  it("lets only the host delete, and removes the recording", async () => {
    const { id, token } = await makeEvent();
    const message = (await (await postVoice(token, WEBM, "audio/webm")).json()) as { id: string };
    const remove = (cookie: string) => exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/${message.id}/delete`, { method: "POST", headers: { cookie } });
    expect((await remove("guest_name=Ann")).status).toBe(403);
    expect(await list(token)).toHaveLength(1);
    const host = await hostCookie();
    expect((await remove(host)).status).toBe(204);
    expect(await list(token)).toEqual([]);
    expect(await env.PHOTOS.head(`events/${id}/guestbook/${message.id}`)).toBeNull();
    expect((await remove(host)).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGIN}/e/${token}/guestbook/${message.id}/audio`)).status).toBe(404);
  });
});

describe("the event page", () => {
  it("shows the Guestbook tab, except on just-me events", async () => {
    const { token } = await makeEvent();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: "guest_name=Ann" } })).text();
    expect(page).toContain('id="guestbook-tab"');
    expect(page).toContain('id="gb-sheet"');
    expect(page).not.toContain('id="gb-delete-sheet"');
    const guestUrl = /src="(\/assets\/guest\.[0-9a-f]+\.js)"/.exec(page)![1]!;
    expect(await (await exports.default.fetch(`${ORIGIN}${guestUrl}`)).text()).toContain('querySelectorAll("a[href], input, select, textarea, button")');
    const justMe = await makeEvent({ justMe: true });
    const viewOnly = await (await exports.default.fetch(`${ORIGIN}/e/${justMe.token}`, { headers: { cookie: "guest_name=Ann" } })).text();
    expect(viewOnly).not.toContain('id="guestbook-tab"');
  });

  it("gives the host a delete confirmation sheet", async () => {
    const { token } = await makeEvent();
    const page = await (await exports.default.fetch(`${ORIGIN}/e/${token}`, { headers: { cookie: await hostCookie() } })).text();
    expect(page).toContain('id="gb-delete-sheet"');
  });

  it("is a part the guestbook adds below the photos, only on paid events that aren't just-me", async () => {
    const paid = await makeEvent();
    const free = await makeEvent();
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE id = ?").bind(free.id).run();
    const justMe = await makeEvent({ justMe: true });
    const forGuest = await guestbookSection(paid.token, false);
    expect(forGuest).toContain('<section id="guestbook"');
    expect(forGuest).toContain(`data-token="${paid.token}" data-host="0"`);
    expect(forGuest).not.toContain('id="gb-download"');
    expect(await guestbookSection(paid.token, true)).toContain('id="gb-download"');
    expect(await guestbookSection(free.token, false)).toBe("");
    expect(await guestbookSection(justMe.token, false)).toBe("");
  });
});

describe("guestbook zip", () => {
  const get = (token: string, cookie: string) => exports.default.fetch(`${ORIGIN}/e/${token}/guestbook.zip`, { headers: { cookie } });

  it("holds the notes and voice files for the host only", async () => {
    const { token } = await makeEvent();
    await postNote(token, "Congratulations!", "guest_name=Ann");
    await postVoice(token, WEBM, "audio/webm", "5", "guest_name=Bo");

    const res = await get(token, await hostCookie());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    const zip = new TextDecoder("latin1").decode(await res.arrayBuffer());
    expect(zip).toContain("guestbook.txt");
    expect(zip).toContain("Ann (");
    expect(zip).toContain("Congratulations!");
    expect(zip).toMatch(/bo-[0-9a-f]{8}\.webm/);

    expect((await get(token, "guest_name=Ann")).status).toBe(403);
    expect((await get(token, "")).status).toBe(403);
  });
});

describe("photos zip", () => {
  const get = async (token: string, cookie: string) => {
    const res = await exports.default.fetch(`${ORIGIN}/e/${token}/photos.zip`, { headers: { cookie } });
    expect(res.status).toBe(200);
    return new TextDecoder("latin1").decode(await res.arrayBuffer());
  };

  it("adds a guestbook folder for the host and not for guests", async () => {
    const { token } = await makeEvent();
    await postNote(token, "Congratulations!", "guest_name=Ann");
    await postVoice(token, WEBM, "audio/webm", "5", "guest_name=Bo");

    const hostZip = await get(token, await hostCookie());
    expect(hostZip).toContain("guestbook/guestbook.txt");
    expect(hostZip).toContain("Congratulations!");
    expect(hostZip).toMatch(/guestbook\/bo-[0-9a-f]{8}\.webm/);

    const guestZip = await get(token, "guest_name=Ann");
    expect(guestZip).not.toContain("guestbook/");
    expect(guestZip).not.toContain("Congratulations!");
  });
});

describe("expiry", () => {
  it("deletes the guestbook rows and recordings with the event", async () => {
    const { id, token } = await makeEvent();
    await postNote(token, "Bye");
    const message = (await (await postVoice(token, WEBM, "audio/webm")).json()) as { id: string };
    const kept = await makeEvent();
    await postNote(kept.token, "Still here");
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    await runExpiry(env);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM guestbook WHERE event_id = ?").bind(id).first<{ n: number }>();
    expect(left!.n).toBe(0);
    expect(await env.PHOTOS.head(`events/${id}/guestbook/${message.id}`)).toBeNull();
    expect(await list(kept.token)).toHaveLength(1);
  });
});

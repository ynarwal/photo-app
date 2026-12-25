import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import app from "../src/index";
import { checkPhoto } from "../src/features/ai-check";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "flags@example.com";
const HOST = "session=s-flags";
const STRANGER = "guest_name=Bob";
const HOUR_MS = 60 * 60 * 1000;

type Scores = { nudity: number; suggestive: number; violence: number; hate: number };
const CLEAN: Scores = { nudity: 0.01, suggestive: 0.04, violence: 0.02, hate: 0.03 };

let eventCount = 0;
let uploadCount = 0;

const answer = (scores: Scores) => ({
  answers: Object.fromEntries(Object.entries(scores).map(([name, noul]) => [name, { type: "noul", noul }])),
});

function withModel(run: (...args: unknown[]) => Promise<unknown>): { aiEnv: Env; model: ReturnType<typeof vi.fn> } {
  const model = vi.fn(run);
  return { aiEnv: { ...env, AI: { run: model } } as unknown as Env, model };
}

const withScores = (scores: Scores) => withModel(async () => answer(scores));

function mockEmail(status = 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status }));
}

const emailsSent = (fetchMock: ReturnType<typeof mockEmail>) => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)) as { to: string; subject: string; text: string; html: string });

async function signInHost() {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("s-flags"));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST_EMAIL, Date.now() + HOUR_MS).run();
}

async function makeEvent({ plan = "guests_50", flagPhotos = 1, approval = 0 } = {}) {
  await signInHost();
  const token = (++eventCount).toString(16).padStart(32, "f");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, flag_photos, approval_required) VALUES (?, 'Party', '2026-06-01', ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST_EMAIL, token, Date.now(), plan, flagPhotos, approval)
    .first<{ id: number }>();
  return { id: row!.id, token };
}

async function upload(aiEnv: Env, token: string, cookie = "guest_name=Ann", size = 100 + ++uploadCount, display: Uint8Array<ArrayBuffer> | null = null) {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", size)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageBytes("image/jpeg", [1, 2, 3])], "t.jpg", { type: "image/jpeg" }));
  if (display) body.append("display", new File([display], "d.jpg", { type: "image/jpeg" }));
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie: `${cookie}; ${await signedGuestCookie(token, crypto.randomUUID())}` } }), aiEnv, ctx);
  await waitOnExecutionContext(ctx);
  expect(response!.status).toBe(201);
  return (await response!.json()) as { id: string; pending: boolean };
}

const stored = (id: string) => env.DB.prepare("SELECT approved, flag FROM photos WHERE id = ?").bind(id).first();
const get = (path: string, cookie: string) => exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: "manual" });

function post(path: string, fields: Record<string, string> = {}) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", body: new URLSearchParams(fields), headers: { cookie: HOST }, redirect: "manual" });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("checking a photo", () => {
  const thumb = new Blob([new Uint8Array([255, 216, 255])], { type: "image/jpeg" });

  it("sends a single copy, with four yes/no questions", async () => {
    const { aiEnv, model } = withScores(CLEAN);
    expect(await checkPhoto(aiEnv, 1, [thumb])).toBeNull();
    const [name, input] = model.mock.calls[0]! as [string, Record<string, unknown>];
    expect(name).toBe("@cf/cloudflare/clef-2");
    expect(input).toMatchObject({ model: "clef-2", state: expect.any(String), images: [{ content_type: "image/jpeg", base64: "/9j/" }] });
    expect(input.questions).toMatchObject({ nudity: { type: "noul" }, suggestive: { type: "noul" }, violence: { type: "noul" }, hate: { type: "noul" } });
  });

  it("sends every copy in one call, each with its own type, and says they should match", async () => {
    const { aiEnv, model } = withScores(CLEAN);
    const png = new Blob([new Uint8Array([137, 80, 78])], { type: "image/png" });
    expect(await checkPhoto(aiEnv, 1, [thumb, png])).toBeNull();
    expect(model).toHaveBeenCalledTimes(1);
    const [, input] = model.mock.calls[0]! as [string, { state: string; images: unknown[] }];
    expect(input.images).toEqual([
      { content_type: "image/jpeg", base64: "/9j/" },
      { content_type: "image/png", base64: "iVBO" },
    ]);
    expect(input.state).toContain("full size");
  });

  it.each([
    ["nudity", { ...CLEAN, nudity: 0.7 }],
    ["suggestive", { ...CLEAN, nudity: 0.69, suggestive: 0.7 }],
    ["nudity", { ...CLEAN, nudity: 0.8, suggestive: 0.95 }],
    ["hate", { ...CLEAN, suggestive: 0.95, violence: 0.75, hate: 0.8 }],
    ["violence", { ...CLEAN, violence: 0.9 }],
    ["hate", { ...CLEAN, nudity: 0.8, violence: 0.1, hate: 0.95 }],
    [null, { nudity: 0.69, suggestive: 0.69, violence: 0.69, hate: 0.69 }],
  ])("answers %s for the likeliest problem over the threshold, with suggestive last", async (flag, scores) => {
    expect(await checkPhoto(withScores(scores).aiEnv, 1, [thumb])).toBe(flag);
  });

  it.each([
    ["nothing", undefined],
    ["no answers", {}],
    ["a missing answer", { answers: { nudity: { noul: 0.1 }, suggestive: { noul: 0.1 }, violence: { noul: 0.1 } } }],
    ["text for a number", { answers: { nudity: { noul: "no" }, suggestive: { noul: 0.1 }, violence: { noul: 0.1 }, hate: { noul: 0.1 } } }],
    ["a number that is no probability", { answers: { nudity: { noul: 7 }, suggestive: { noul: 0.1 }, violence: { noul: 0.1 }, hate: { noul: 0.1 } } }],
  ])("says the photo is unchecked when the model returns %s", async (_, output) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await checkPhoto(withModel(async () => output).aiEnv, 1, [thumb])).toBe("unchecked");
  });

  it("says the photo is unchecked, and logs the event, when the model fails or takes too long", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = withModel(() => Promise.reject(new Error("out of capacity")));
    expect(await checkPhoto(failing.aiEnv, 41, [thumb])).toBe("unchecked");
    const stuck = withModel(() => new Promise(() => {}));
    expect(await checkPhoto(stuck.aiEnv, 42, [thumb], 20)).toBe("unchecked");
    expect(log.mock.calls).toEqual([["photo check failed for event 41: out of capacity"], ["photo check failed for event 42: timed out after 20 ms"]]);
  });
});

describe("uploading to an event with the AI check on", () => {
  it("shows a clean photo straight away, with no email", async () => {
    const fetchMock = mockEmail();
    const { token } = await makeEvent();
    const photo = await upload(withScores(CLEAN).aiEnv, token);
    expect(photo.pending).toBe(false);
    expect(await stored(photo.id)).toEqual({ approved: 1, flag: null });
    expect((await get(`/e/${token}/photos/${photo.id}/thumb`, STRANGER)).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const FINE_THUMB_BASE64 = btoa(String.fromCharCode(...imageBytes("image/jpeg", [1, 2, 3])));
  const NUDE_DISPLAY = imageBytes("image/jpeg", [6, 6, 6]);
  const CLEAN_DISPLAY = imageBytes("image/jpeg", [7, 7, 7]);
  // Flags any upload with a copy other than the fine thumbnail and the clean display copy.
  // The zip's file names are plain bytes in it.
  const zipNames = async (token: string) => new TextDecoder("latin1").decode(await (await get(`/e/${token}/photos.zip`, STRANGER)).arrayBuffer());
  const judgingEachCopy = () =>
    withModel(async (...args) => {
      const { images } = args[1] as { images: { base64: string }[] };
      const known = [FINE_THUMB_BASE64, btoa(String.fromCharCode(...CLEAN_DISPLAY))];
      return answer(images.every(({ base64 }) => known.includes(base64)) ? CLEAN : { ...CLEAN, nudity: 0.9 });
    });

  it("hides a photo whose thumbnail looks fine but whose full-size copy is flagged, until the host approves it", async () => {
    mockEmail();
    const { id, token } = await makeEvent();
    const { aiEnv, model } = judgingEachCopy();
    const photo = await upload(aiEnv, token, "guest_name=Ann", 100 + ++uploadCount, NUDE_DISPLAY);
    expect(model).toHaveBeenCalledTimes(1);
    expect(photo.pending).toBe(true);
    expect(await stored(photo.id)).toEqual({ approved: 0, flag: "nudity" });
    for (const kind of ["thumb", "display", "original"]) expect((await get(`/e/${token}/photos/${photo.id}/${kind}`, STRANGER)).status, kind).toBe(404);
    expect(await (await get(`/e/${token}`, STRANGER)).text()).not.toContain(photo.id);
    expect(await zipNames(token)).not.toContain(photo.id.slice(0, 8));

    expect((await post(`/host/events/${id}/review/${photo.id}/approve`)).status).toBe(303);
    for (const kind of ["thumb", "display", "original"]) expect((await get(`/e/${token}/photos/${photo.id}/${kind}`, STRANGER)).status, kind).toBe(200);
    expect(await zipNames(token)).toContain(photo.id.slice(0, 8));
  });

  it("shows a photo straight away when its thumbnail and full-size copy both look fine", async () => {
    const fetchMock = mockEmail();
    const { token } = await makeEvent();
    const { aiEnv, model } = judgingEachCopy();
    const photo = await upload(aiEnv, token, "guest_name=Ann", 100 + ++uploadCount, CLEAN_DISPLAY);
    expect(model).toHaveBeenCalledTimes(1);
    expect(photo.pending).toBe(false);
    expect(await stored(photo.id)).toEqual({ approved: 1, flag: null });
    expect((await get(`/e/${token}/photos/${photo.id}/display`, STRANGER)).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("checks the original when no screen-sized copy came, because that is what opens full size", async () => {
    mockEmail();
    const { token } = await makeEvent();
    const { aiEnv, model } = judgingEachCopy();
    const photo = await upload(aiEnv, token);
    const [, input] = model.mock.calls[0]! as [string, { images: { base64: string }[] }];
    expect(input.images).toHaveLength(2);
    expect(input.images[0]!.base64).toBe(FINE_THUMB_BASE64);
    expect(photo.pending).toBe(true);
  });

  it("hides a flagged photo from other guests and tells the uploader only that it is waiting", async () => {
    mockEmail();
    const { token } = await makeEvent();
    const photo = await upload(withScores({ ...CLEAN, nudity: 0.9 }).aiEnv, token);
    expect(photo).toEqual({ id: photo.id, pending: true, saveName: expect.any(String) });
    expect(await stored(photo.id)).toEqual({ approved: 0, flag: "nudity" });
    for (const kind of ["thumb", "display", "original"]) {
      expect((await get(`/e/${token}/photos/${photo.id}/${kind}`, STRANGER)).status, kind).toBe(404);
      expect((await get(`/e/${token}/photos/${photo.id}/${kind}`, HOST)).status, kind).toBe(200);
    }
    expect(await (await get(`/e/${token}`, STRANGER)).text()).not.toContain(photo.id);
  });

  it("keeps the upload, hidden, when the check fails", async () => {
    mockEmail();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { token } = await makeEvent();
    const photo = await upload(withModel(() => Promise.reject(new Error("down"))).aiEnv, token);
    expect(photo.pending).toBe(true);
    expect(await stored(photo.id)).toEqual({ approved: 0, flag: "unchecked" });
  });

  it("checks a photo held past the guest limit", async () => {
    mockEmail();
    const { id, token } = await makeEvent({ plan: "guests_25" });
    const guests = Array.from({ length: 25 }, (_, n) => env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, 0)").bind(id, `g${n}`));
    await env.DB.batch(guests);
    const photo = await upload(withScores({ ...CLEAN, hate: 0.9 }).aiEnv, token);
    expect(await env.DB.prepare("SELECT held, flag FROM photos WHERE id = ?").bind(photo.id).first()).toEqual({ held: 1, flag: "hate" });
  });

  it("doesn't ask the model when the setting is off, approval is on, the host uploads or the event has the file", async () => {
    const { aiEnv, model } = withScores({ ...CLEAN, nudity: 0.9 });
    expect((await upload(aiEnv, (await makeEvent({ flagPhotos: 0 })).token)).pending).toBe(false);

    const approved = await upload(aiEnv, (await makeEvent({ approval: 1 })).token);
    expect(await stored(approved.id)).toEqual({ approved: 0, flag: null });

    const { token } = await makeEvent();
    expect((await upload(aiEnv, token, `${HOST}; guest_name=Host`, 5000)).pending).toBe(false);
    expect((await upload(aiEnv, token, "guest_name=Ann", 5000)).pending).toBe(false);
    expect(model).not.toHaveBeenCalled();
  });
});

describe("the email about a flagged photo", () => {
  const FLAGGED = { ...CLEAN, violence: 0.9 };

  it("gives the reason and a link, never the photo, at most once an hour", async () => {
    const fetchMock = mockEmail();
    const { id, token } = await makeEvent();
    const { aiEnv } = withScores(FLAGGED);
    const photo = await upload(aiEnv, token);
    await upload(aiEnv, token);
    expect(emailsSent(fetchMock)).toHaveLength(1);
    const [email] = emailsSent(fetchMock);
    expect(email!.to).toBe(HOST_EMAIL);
    expect(email!.subject).toBe("A photo is waiting for you: Party");
    expect(email!.text).toContain("may show violence");
    expect(email!.text).toContain(`/host/events/${id}`);
    expect(email!.html).not.toContain(photo.id);

    await env.DB.prepare("UPDATE events SET flag_emailed_at = ? WHERE id = ?").bind(Date.now() - HOUR_MS, id).run();
    await upload(aiEnv, token);
    expect(emailsSent(fetchMock)).toHaveLength(2);
  });

  it("is tried again on the next flagged photo when sending fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = mockEmail(500);
    const { id, token } = await makeEvent();
    const { aiEnv } = withScores(FLAGGED);
    await upload(aiEnv, token);
    expect(await env.DB.prepare("SELECT flag_emailed_at FROM events WHERE id = ?").bind(id).first()).toEqual({ flag_emailed_at: null });
    await upload(aiEnv, token);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("the host's review list", () => {
  async function addPending(eventId: number, flag: string | null) {
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, flag) VALUES (?, ?, 'Ann', 'image/jpeg', ?, 0, ?)").bind(id, eventId, Date.now(), flag).run();
    return id;
  }

  it("gives each flagged photo's reason, and Approve all leaves out the ones flagged for what they show", async () => {
    const { id } = await makeEvent();
    const [waiting, unchecked, nudity, suggestive, violence, hate] = [await addPending(id, null), await addPending(id, "unchecked"), await addPending(id, "nudity"), await addPending(id, "suggestive"), await addPending(id, "violence"), await addPending(id, "hate")];
    const page = await (await get(`/host/events/${id}`, HOST)).text();
    for (const label of ["May show nudity", "May be sexually suggestive", "May show violence", "May show a hate symbol", "Couldn’t be checked"]) expect(page).toContain(`<small>${label}</small>`);
    expect(page).toContain(`name="photos" value="${waiting},${unchecked}"`);

    const everyId = [waiting, unchecked, nudity, suggestive, violence, hate].join(",");
    expect((await post(`/host/events/${id}/review/all/approve`, { photos: everyId })).status).toBe(303);
    expect((await post(`/host/events/${id}/review/all/approve`)).status).toBe(303);
    for (const photo of [waiting, unchecked]) expect((await stored(photo))!.approved).toBe(1);
    for (const photo of [nudity, suggestive, violence, hate]) expect((await stored(photo))!.approved).toBe(0);

    expect(await (await get(`/host/events/${id}`, HOST)).text()).not.toContain("Approve all");
    expect((await post(`/host/events/${id}/review/${nudity}/approve`)).status).toBe(303);
    expect((await stored(nudity))!.approved).toBe(1);
  });
});

describe("the setting", () => {
  const setting = (id: number) => env.DB.prepare("SELECT flag_photos FROM events WHERE id = ?").bind(id).first<number>("flag_photos");

  it("turns on and off on a paid event", async () => {
    const { id } = await makeEvent({ flagPhotos: 0 });
    const row = /data-sheet="flag-photos-sheet".*?<span class="value">(On|Off)</s;
    expect(row.exec(await (await get(`/host/events/${id}/settings`, HOST)).text())![1]).toBe("Off");
    expect((await post(`/host/events/${id}/flag-photos`, { flag_photos: "1" })).status).toBe(303);
    expect(await setting(id)).toBe(1);
    expect(row.exec(await (await get(`/host/events/${id}/settings`, HOST)).text())![1]).toBe("On");
    expect((await post(`/host/events/${id}/flag-photos`)).status).toBe(303);
    expect(await setting(id)).toBe(0);
  });

  it("tells the host that a video is judged by its still alone", async () => {
    const { id } = await makeEvent({ flagPhotos: 1 });
    expect(await (await get(`/host/events/${id}/settings`, HOST)).text()).toContain("For a video, it only sees the still picture shown in the grid.");
  });

  it("is refused and not shown on a free event", async () => {
    const { id } = await makeEvent({ plan: "free", flagPhotos: 0 });
    expect((await post(`/host/events/${id}/flag-photos`, { flag_photos: "1" })).status).toBe(403);
    expect(await setting(id)).toBe(0);
    expect(await (await get(`/host/events/${id}/settings`, HOST)).text()).not.toContain("flag-photos-sheet");
  });

  it("is not shown on a Just me event", async () => {
    const { id } = await makeEvent();
    await env.DB.prepare("UPDATE events SET just_me = 1 WHERE id = ?").bind(id).run();
    expect(await (await get(`/host/events/${id}/settings`, HOST)).text()).not.toContain("flag-photos-sheet");
  });
});

describe("what the pages say", () => {
  it("tells visitors about the check on the privacy page and among the paid features", async () => {
    expect(await (await get("/privacy", "")).text()).toContain("an AI model run by Cloudflare checks a small copy of each new photo");
    expect(await (await get("/pricing", "")).text()).toMatch(/<h3>Paid events also get<\/h3><ul>(?:(?!<\/ul>).)*Approve photos yourself, or have AI check them\.<\/span><\/li>/);
  });
});

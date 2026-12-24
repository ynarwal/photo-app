import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { runExpiry } from "../src/index";

const ORIGIN = "https://example.com";
const PHOTO = "22222222-2222-2222-2222-222222222222";

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signIn(email: string, token: string) {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), email, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeEvent(host: string, token: string) {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(host, "Party", "2026-06-01", token, Date.now())
    .first<{ id: number }>();
  await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(PHOTO).run();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(PHOTO, row!.id, "Ann", "image/jpeg", Date.now())
    .run();
  await env.PHOTOS.put(`events/${row!.id}/${PHOTO}/thumb`, "thumb");
  await env.PHOTOS.put(`events/${row!.id}/${PHOTO}/original`, "orig");
  return row!.id;
}

const setPassword = (id: number, cookie: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}/host/events/${id}/password`, {
    method: "POST",
    headers: { cookie },
    body: new URLSearchParams(fields),
    redirect: "manual",
  });

const enter = (token: string, password: string, ip = "1.1.1.1") =>
  exports.default.fetch(`${ORIGIN}/e/${token}/password`, {
    method: "POST",
    headers: { "cf-connecting-ip": ip },
    body: new URLSearchParams({ password }),
    redirect: "manual",
  });

function accessCookie(res: Response) {
  return res.headers.get("set-cookie")!.split(";")[0]!;
}

const FILE_PATHS = (t: string) => [
  `/e/${t}/photos/${PHOTO}/thumb`,
  `/e/${t}/photos/${PHOTO}/original`,
  `/e/${t}/photos/${PHOTO}/original?download`,
  `/e/${t}/photos.zip`,
  `/e/${t}/photos/${PHOTO}/comments`,
];

describe("event password", () => {
  it("leaves events without a password open", async () => {
    const t = "a1".repeat(16);
    await makeEvent("pw0@example.com", t);
    for (const path of FILE_PATHS(t)) expect((await exports.default.fetch(`${ORIGIN}${path}`)).status).toBe(200);
    const res = await exports.default.fetch(`${ORIGIN}/e/${t}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Your name");
    expect((await enter(t, "x")).headers.get("location")).toBe(`/e/${t}`);
  });

  it("blocks every guest route until the right password is entered", async () => {
    const t = "a2".repeat(16);
    const id = await makeEvent("pw1@example.com", t);
    const host = await signIn("pw1@example.com", "tok-pw-1");
    expect((await setPassword(id, host, { protect: "1", password: "secret" })).status).toBe(303);
    const row = await env.DB.prepare("SELECT password_hash, password_salt FROM events WHERE id = ?").bind(id).first<{ password_hash: string; password_salt: string }>();
    expect(row!.password_hash).not.toContain("secret");
    expect(row!.password_salt).toBeTruthy();

    const page = await exports.default.fetch(`${ORIGIN}/e/${t}`);
    expect(page.status).toBe(401);
    const text = await page.text();
    expect(text).toContain('type="password"');
    expect(text).toMatch(/<button type="button" class="show-password"[^>]*>Show<span> password<\/span><\/button>/);
    expect(text).not.toContain("Your name");
    for (const path of FILE_PATHS(t)) expect((await exports.default.fetch(`${ORIGIN}${path}`)).status).toBe(401);
    for (const path of [`/e/${t}/photos`, `/e/${t}/name`, `/e/${t}/photos/${PHOTO}/like`, `/e/${t}/photos/${PHOTO}/comments`]) {
      expect((await exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", body: new URLSearchParams({ name: "x" }) })).status).toBe(401);
    }

    const wrong = await enter(t, "nope");
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const refused = await wrong.text();
    expect(refused).toContain("wrong");
    expect(refused).toMatch(/<input type="password"[^>]* aria-invalid="true" aria-describedby="password-error">/);
    expect(refused).toContain('<p id="password-error" role="alert">That password is wrong. Try again.</p>');
    expect(text).not.toContain("aria-invalid");

    const right = await enter(t, "secret");
    expect(right.status).toBe(303);
    const setCookie = right.headers.get("set-cookie")!;
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain(`Path=/e/${t}`);
    const cookie = accessCookie(right);
    for (const path of FILE_PATHS(t)) {
      expect((await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } })).status).toBe(200);
    }
    expect(await (await exports.default.fetch(`${ORIGIN}/e/${t}`, { headers: { cookie } })).text()).toContain("Your name");
  });

  it("lets the host in without the password", async () => {
    const t = "a3".repeat(16);
    const id = await makeEvent("pw2@example.com", t);
    const host = await signIn("pw2@example.com", "tok-pw-2");
    await setPassword(id, host, { protect: "1", password: "secret" });
    const res = await exports.default.fetch(`${ORIGIN}/e/${t}/photos/${PHOTO}/thumb`, { headers: { cookie: host } });
    expect(res.status).toBe(200);
    const other = await signIn("other-pw@example.com", "tok-pw-other");
    expect((await exports.default.fetch(`${ORIGIN}/e/${t}`, { headers: { cookie: other } })).status).toBe(401);
  });

  it("invalidates cookies when the password changes or is removed", async () => {
    const t = "a4".repeat(16);
    const id = await makeEvent("pw3@example.com", t);
    const host = await signIn("pw3@example.com", "tok-pw-3");
    await setPassword(id, host, { protect: "1", password: "first" });
    const cookie = accessCookie(await enter(t, "first"));
    const thumb = (c: string) => exports.default.fetch(`${ORIGIN}/e/${t}/photos/${PHOTO}/thumb`, { headers: { cookie: c } });
    expect((await thumb(cookie)).status).toBe(200);

    await setPassword(id, host, { protect: "1", password: "second" });
    expect((await thumb(cookie)).status).toBe(401);
    expect((await enter(t, "first")).status).toBe(401);
    const second = accessCookie(await enter(t, "second"));
    expect(second).not.toBe(cookie);

    await setPassword(id, host, { protect: "1", password: "" });
    expect((await thumb(second)).status).toBe(200);

    expect((await setPassword(id, host, {})).status).toBe(303);
    expect((await thumb("")).status).toBe(200);
    await setPassword(id, host, { protect: "1", password: "second" });
    expect((await thumb(second)).status).toBe(401);
  });

  it("rejects short passwords and other hosts", async () => {
    const t = "a5".repeat(16);
    const id = await makeEvent("pw4@example.com", t);
    const host = await signIn("pw4@example.com", "tok-pw-4");
    expect((await setPassword(id, host, { protect: "1", password: "abc" })).status).toBe(400);
    const other = await signIn("pw4-other@example.com", "tok-pw-5");
    expect((await setPassword(id, other, { protect: "1", password: "abcd" })).status).toBe(404);
    expect((await exports.default.fetch(`${ORIGIN}/e/${t}`)).status).toBe(200);
    expect((await setPassword(id, "", { protect: "1", password: "abcd" })).status).toBe(302);
  });

  it("limits wrong attempts per event and address", async () => {
    const t = "a6".repeat(16);
    const id = await makeEvent("pw5@example.com", t);
    const host = await signIn("pw5@example.com", "tok-pw-6");
    await setPassword(id, host, { protect: "1", password: "secret" });
    for (let i = 0; i < 10; i++) expect((await enter(t, "bad", "9.9.9.9")).status).toBe(401);
    expect((await enter(t, "bad", "9.9.9.9")).status).toBe(429);
    expect((await enter(t, "secret", "9.9.9.9")).status).toBe(429);
    expect((await enter(t, "secret", "8.8.8.8")).status).toBe(303);

    await runExpiry(env, Date.now() + 16 * 60 * 1000);
    expect((await enter(t, "secret", "9.9.9.9")).status).toBe(303);
  });

  it("shows the switch and share note on the host page", async () => {
    const t = "a7".repeat(16);
    const id = await makeEvent("pw6@example.com", t);
    const host = await signIn("pw6@example.com", "tok-pw-7");
    const page = () => exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie: host } }).then((r) => r.text());
    let text = await page();
    expect(text).toContain("Password protect this event");
    expect(text).not.toContain("Guests will also need the password");
    await setPassword(id, host, { protect: "1", password: "secret" });
    text = await page();
    expect(text).toContain("Guests will also need the password");
    expect(text).not.toContain("secret");
    expect(text).toMatch(/name="protect"[^>]* checked/);
  });
});

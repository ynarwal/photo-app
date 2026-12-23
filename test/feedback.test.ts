import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FROM_ADDRESS } from "../src/core/email";
import { hashToken } from "../src/core/host-session";
import { feedback } from "../src/features/feedback";
import { emailNewNotes } from "../src/features/feedback/digest";
import { MESSAGE_MAX } from "../src/features/feedback/note";
import { deleteOldAttempts } from "../src/features/feedback/queries";

const ORIGIN = "https://example.com";
const MINUTE = 60_000;
const NOW = Date.now();

type Row = { token: string; kind: string; message: string; email: string | null; answer: string | null; emailed_at: number | null };

function post(path: string, fields: Record<string, string>, ip = crypto.randomUUID()) {
  return exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", redirect: "manual", headers: { "cf-connecting-ip": ip }, body: new URLSearchParams(fields) });
}

async function notes(): Promise<Row[]> {
  return (await env.DB.prepare("SELECT * FROM feedback_notes ORDER BY id").all<Row>()).results;
}

async function storeNote(fields: Partial<Row> & { created_at?: number }): Promise<string> {
  const token = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO feedback_notes (token, kind, message, email, answer, created_at, emailed_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(token, fields.kind ?? "idea", fields.message ?? "sing", fields.email ?? null, fields.answer ?? null, fields.created_at ?? NOW, fields.emailed_at ?? null)
    .run();
  return token;
}

function mockResend(respond: () => Response | Promise<Response> = () => Response.json({ id: "email" })) {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => respond());
  return () => spy.mock.calls.map(([, init]) => JSON.parse(String(init!.body)) as { to: string; subject: string; text: string });
}

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM feedback_notes"), env.DB.prepare("DELETE FROM feedback_attempts")]);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("sending feedback", () => {
  it("keeps the note, then shows it back with one more question", async () => {
    const res = await post("/feedback", { kind: "problem", message: "  the car park\r\nhad no signal ", email: " ann@example.com " });
    expect(res.status).toBe(303);
    const [note] = await notes();
    expect(note).toMatchObject({ kind: "problem", message: "the car park\nhad no signal", email: "ann@example.com", answer: null, emailed_at: null });
    expect(res.headers.get("location")).toBe(`/feedback?sent=${note!.token}`);
    const page = await (await exports.default.fetch(`${ORIGIN}/feedback?sent=${note!.token}`)).text();
    expect(page).toContain("It let me down when the car park\nhad no signal");
    expect(page).toContain("What phone or computer were you using?");
    expect(page).not.toContain("ann@example.com");
  });

  it("needs no email address, and takes an unknown kind as an idea", async () => {
    expect((await post("/feedback", { kind: "rant", message: "sing" })).status).toBe(303);
    expect((await notes())[0]).toMatchObject({ kind: "idea", email: null });
  });

  it.each([
    ["an empty note", { message: "   " }, "message", "Write a few words first, then send it."],
    ["a note that is too long", { message: "a".repeat(MESSAGE_MAX + 1) }, "message", "That’s over 2,000 characters."],
    ["a broken email address", { message: "sing", email: "ann@" }, "email", "That email address doesn’t look right."],
  ])("refuses %s and keeps nothing", async (_, fields, field, error) => {
    const res = await post("/feedback", { kind: "praise", ...fields });
    const page = await res.text();
    expect(res.status).toBe(400);
    expect(page).toContain(error);
    expect(page).toMatch(new RegExp(`name="${field}"[^>]*aria-invalid="true"`));
    expect(page).toMatch(/value="praise" checked/);
    expect(await notes()).toEqual([]);
  });

  it("answers a request with no form in it", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/feedback`, { method: "POST", body: "nothing", headers: { "content-type": "text/plain" } });
    expect(res.status).toBe(400);
  });

  it("shows what someone typed as text, never as markup", async () => {
    const attack = "<script>alert(1)</script>";
    const refused = await (await post("/feedback", { message: attack, email: "bad" })).text();
    expect(refused).not.toContain(attack);
    const token = await storeNote({ message: attack });
    expect(await (await exports.default.fetch(`${ORIGIN}/feedback?sent=${token}`)).text()).not.toContain(attack);
  });

  it("stops one address after ten notes in an hour, keeps their words, and lets others through", async () => {
    const statuses = [];
    for (let i = 0; i < 10; i++) statuses.push((await post("/feedback", { message: `note ${i}` }, "1.1.1.1")).status);
    expect(new Set(statuses)).toEqual(new Set([303]));
    const refused = await post("/feedback", { message: "one more", email: "ann@example.com" }, "1.1.1.1");
    expect(refused.status).toBe(429);
    const page = await refused.text();
    expect(page).toContain("You’ve sent a lot in the last hour.");
    expect(page).toContain("one more");
    expect(page).toContain("ann@example.com");
    expect((await post("/feedback", { message: "hello" }, "2.2.2.2")).status).toBe(303);
    expect(await notes()).toHaveLength(11);
  });

  it("forgets addresses after an hour", async () => {
    await env.DB.prepare("INSERT INTO feedback_attempts (ip, attempted_at) VALUES ('old', ?), ('new', ?)").bind(NOW - 61 * MINUTE, NOW).run();
    await feedback.scheduled!(env);
    expect((await env.DB.prepare("SELECT ip FROM feedback_attempts").all()).results).toEqual([{ ip: "new" }]);
    await deleteOldAttempts(env, NOW + 61 * MINUTE);
    expect((await env.DB.prepare("SELECT ip FROM feedback_attempts").all()).results).toEqual([]);
  });

  it("links a signed-out visitor to sign in, and a host both ways between their events and the page", async () => {
    expect(await (await exports.default.fetch(`${ORIGIN}/feedback`)).text()).toContain('<a href="/login">Sign in</a>');
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'host-feedback@example.com', ?)").bind(await hashToken("tok-feedback"), NOW + 60 * MINUTE).run();
    const asHost = async (path: string) => (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie: "session=tok-feedback" } })).text();
    expect(await asHost("/feedback")).toContain('<a href="/host">Your events</a>');
    expect(await asHost("/host")).toContain('<a class="feedback-link" href="/feedback">');
  });
});

describe("the follow-up question", () => {
  it("adds the answer once, and thanks them", async () => {
    const token = await storeNote({});
    const res = await post("/feedback/answer", { token, answer: "At the wedding" });
    expect(res.headers.get("location")).toBe(`/feedback?sent=${token}`);
    await post("/feedback/answer", { token, answer: "Changed my mind" });
    expect((await notes())[0]!.answer).toBe("At the wedding");
    const page = await (await exports.default.fetch(`${ORIGIN}/feedback?sent=${token}`)).text();
    expect(page).toContain("That helps. Thank you.");
    expect(page).not.toContain("/feedback/answer");
  });

  it("leaves the question open after an empty answer", async () => {
    const token = await storeNote({});
    expect((await post("/feedback/answer", { token, answer: " " })).status).toBe(303);
    expect((await notes())[0]!.answer).toBeNull();
  });

  it("closes after half an hour, and offers the answer as a new note", async () => {
    const token = await storeNote({ message: "old wish", created_at: NOW - 31 * MINUTE });
    const res = await post("/feedback/answer", { token, answer: "Late thought" });
    const page = await res.text();
    expect(res.status).toBe(400);
    expect(page).toContain("That question has closed");
    expect(page).toContain("Late thought");
    expect(await (await exports.default.fetch(`${ORIGIN}/feedback?sent=${token}`)).text()).not.toContain("old wish");
    expect((await notes())[0]!.answer).toBeNull();
  });
});

describe("the email with new notes", () => {
  it("sends an answered note to the site's own address, once", async () => {
    const sent = mockResend();
    await storeNote({ message: "sing\nloudly", answer: "At the wedding", email: "ann@example.com" });
    await feedback.everyFiveMinutes!(env);
    await feedback.everyFiveMinutes!(env);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ to: FROM_ADDRESS, subject: "I wish it could sing loudly" });
    expect(sent()[0]!.text).toBe("I wish it could…\nsing\nloudly\n\nWhat would you use that for first?\nAt the wedding\n\nWrite back to: ann@example.com");
  });

  it("waits half an hour for an answer, then sends the note without one", async () => {
    const sent = mockResend();
    await storeNote({ message: "a".repeat(200) });
    await emailNewNotes(env, NOW + 29 * MINUTE);
    expect(sent()).toEqual([]);
    await emailNewNotes(env, NOW + 31 * MINUTE);
    expect(sent()[0]!.subject).toHaveLength(80);
    expect(sent()[0]!.text).toContain("They left no email address.");
  });

  it("puts several notes in one email, at most one an hour", async () => {
    const sent = mockResend();
    await storeNote({ message: "first wish", answer: "yes" });
    await storeNote({ message: "second wish", answer: "yes" });
    await emailNewNotes(env, NOW);
    expect(sent()[0]!.subject).toBe("2 notes from the feedback page");
    await storeNote({ message: "third wish", answer: "yes" });
    await emailNewNotes(env, NOW + 59 * MINUTE);
    expect(sent()).toHaveLength(1);
    await emailNewNotes(env, NOW + 61 * MINUTE);
    expect(sent()[1]!.text).toContain("third wish");
    expect(sent()[1]!.text).not.toContain("first wish");
  });

  it("keeps a note for the next run when the email fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let isDown = true;
    const sent = mockResend(() => (isDown ? new Response(null, { status: 500 }) : Response.json({ id: "email" })));
    await storeNote({ answer: "yes" });
    await emailNewNotes(env, NOW);
    expect((await notes())[0]!.emailed_at).toBeNull();
    isDown = false;
    await emailNewNotes(env, NOW);
    expect(sent()).toHaveLength(2);
    expect((await notes())[0]!.emailed_at).toBe(NOW);
  });
});

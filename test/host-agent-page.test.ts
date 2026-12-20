import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "assistant-page@example.com";
const NEWCOMER_EMAIL = "assistant-newcomer@example.com";
const HOUR_MS = 60 * 60 * 1000;

const FLAG_ON: Env = { ...env, FEATURE_FLAG_AI: "on" };
const FLAG_OFF: [string, Env][] = [["missing", env], ["off", { ...env, FEATURE_FLAG_AI: "off" }]];

let eventPath = "";

async function signIn(session: string, email: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + HOUR_MS).run();
}

async function page(path: string, withEnv: Env, session = "s-assistant"): Promise<string> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request<unknown, IncomingRequestCfProperties>(`${ORIGIN}${path}`, { headers: { cookie: `session=${session}` } }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  expect(response.status).toBe(200);
  return response.text();
}

beforeAll(async () => {
  await signIn("s-assistant", HOST_EMAIL);
  await signIn("s-newcomer", NEWCOMER_EMAIL);
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Garden party', '2027-06-01', ?, ?) RETURNING id")
    .bind(HOST_EMAIL, "a9".repeat(16), Date.now())
    .first<{ id: number }>();
  eventPath = `/host/events/${row!.id}`;
});

describe("the assistant's card", () => {
  it("is at the top of the event's page, hidden until its script runs", async () => {
    const html = await page(eventPath, FLAG_ON);
    expect(html).toMatch(new RegExp(`<section class="event"><section class="assistant" id="assistant" aria-labelledby="assistant-title" data-endpoint="${eventPath}/agent" hidden`));
    expect(html).toMatch(/src="\/assets\/assistant\.[0-9a-f]+\.js"/);
  });

  it("asks for a new event on the host's home page, with and without events", async () => {
    for (const session of ["s-assistant", "s-newcomer"]) {
      const html = await page("/host", FLAG_ON, session);
      expect(html).toContain('data-endpoint="/host/agent" hidden');
      expect(html).toContain("Describe your event");
    }
  });

  it.each(FLAG_OFF)("is on neither page while FEATURE_FLAG_AI is %s", async (_, flagOff) => {
    for (const path of ["/host", eventPath]) {
      const html = await page(path, flagOff);
      expect(html).not.toContain('id="assistant"');
      expect(html).not.toContain("/assets/assistant.");
    }
  });
});

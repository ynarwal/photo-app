import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import packageJson from "../package.json";
import { DETECTOR_URL, RECOGNIZER_URL, RUNTIME_URL, RUNTIME_VERSION } from "../src/features/faces/client/_face-files";

const ORIGIN = "https://example.com";
const TOKEN = "e".repeat(32);
const SERVED_FILES = Object.keys(import.meta.glob("../public/**/*.onnx", { query: "?url" }));

async function hash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("the host's face test page", () => {
  let eventId = 0;
  const open = (cookie: string) => exports.default.fetch(`${ORIGIN}/host/events/${eventId}/face-test`, { headers: { cookie }, redirect: "manual" });

  beforeAll(async () => {
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('face-test@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id").bind(TOKEN, Date.now()).first<{ id: number }>();
    eventId = event!.id;
    for (const [email, token] of [["face-test@example.com", "tok-face-test"], ["someone-else@example.com", "tok-face-other"]] as const) {
      await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash(token), email, Date.now() + 3600_000).run();
    }
  });

  it("opens for the event's host and asks for a selfie", async () => {
    const response = await open("session=tok-face-test");
    expect(response.status).toBe(200);
    const page = await response.text();
    expect(page).toContain("Take a selfie");
    expect(page).toContain(`data-token="${TOKEN}"`);
    expect(page).toContain("noindex");
  });

  it("stays shut to another host and to a guest", async () => {
    expect((await open("session=tok-face-other")).status).toBe(404);
    const guest = await open("guest_name=Ann");
    expect(guest.status).toBe(404);
    expect(await guest.text()).not.toContain(TOKEN);
  });

  it("never names a face model in the page, so nothing downloads before the selfie", async () => {
    const page = await (await open("session=tok-face-test")).text();
    for (const url of [DETECTOR_URL, RECOGNIZER_URL, RUNTIME_URL]) expect(page).not.toContain(url);
  });
});

describe("the face model files", () => {
  it("are in public/ under the names the browser asks for", () => {
    expect(SERVED_FILES).toEqual(expect.arrayContaining([`../public${DETECTOR_URL}`, `../public${RECOGNIZER_URL}`]));
  });

  it("come with the runtime version that is installed", () => {
    expect(packageJson.dependencies["onnxruntime-web"]).toBe(RUNTIME_VERSION);
  });
});

import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import packageJson from "../package.json";
import { DETECTOR_URL, RECOGNIZER_URL, RUNTIME_URL, RUNTIME_VERSION } from "../src/features/faces/client/_face-files";

const ORIGIN = "https://example.com";
const TOKEN = "e".repeat(32);
const SERVED_FILES = Object.keys(import.meta.glob("../public/**/*.onnx", { query: "?url" }));

async function hash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("the old face test page", () => {
  it("gives the host the same not found page as a stranger", async () => {
    const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('face-test@example.com', 'Party', '2026-06-01', ?, ?) RETURNING id").bind(TOKEN, Date.now()).first<{ id: number }>();
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash("tok-face-test"), "face-test@example.com", Date.now() + 3600_000).run();
    const open = (cookie: string) => exports.default.fetch(`${ORIGIN}/host/events/${event!.id}/face-test`, { headers: { cookie }, redirect: "manual" });

    const host = await open("session=tok-face-test");
    const stranger = await open("guest_name=Ann");
    expect(host.status).toBe(404);
    expect(stranger.status).toBe(404);
    const page = await host.text();
    expect(page).toBe(await stranger.text());
    expect(page).not.toContain(TOKEN);
    expect(page).not.toContain(RUNTIME_URL);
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

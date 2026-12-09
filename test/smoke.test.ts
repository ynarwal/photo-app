import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { runSmoke } from "../scripts/smoke";

const SITE = "https://example.com";
const worker = (request: Request) => exports.default.fetch(request);

let seq = 0;
const nextToken = () => `5${String(++seq).padStart(31, "0")}`;

async function addEvent() {
  const token = nextToken();
  await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Smoke", "2026-06-01", token, Date.now())
    .run();
  return token;
}

async function photoCount() {
  return (await env.DB.prepare("SELECT COUNT(*) AS n FROM photos").first<{ n: number }>())!.n;
}

describe("post-deploy smoke script", () => {
  it("passes against a working site and leaves no photo behind", async () => {
    const token = await addEvent();
    const other = await addEvent();
    await runSmoke({ site: SITE, eventLink: `${SITE}/e/${token}`, otherEventLink: `${SITE}/e/${other}` }, worker);
    expect(await photoCount()).toBe(0);
  });

  it("fails when the guest page loses its upload button", async () => {
    const token = await addEvent();
    const broken = async (request: Request) => {
      const response = await worker(request);
      if (request.method !== "GET" || new URL(request.url).pathname !== `/e/${token}`) return response;
      return new Response((await response.text()).replace('id="add"', 'id="x"'), response);
    };
    await expect(runSmoke({ site: SITE, eventLink: `${SITE}/e/${token}` }, broken)).rejects.toThrow("upload button");
  });

  it("fails when the upload breaks", async () => {
    const token = await addEvent();
    const broken = async (request: Request) =>
      request.method === "POST" && request.url.endsWith("/photos") ? new Response("no", { status: 500 }) : worker(request);
    await expect(runSmoke({ site: SITE, eventLink: `${SITE}/e/${token}` }, broken)).rejects.toThrow("upload");
  });

  it("fails when the event does not exist", async () => {
    await expect(runSmoke({ site: SITE, eventLink: `${SITE}/e/${nextToken()}` }, worker)).rejects.toThrow("expected 303, got 404");
  });
});

import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Browser, type Page } from "./test";
import { BASE_URL, runSql, TODAY } from "./worker";

// Three seconds of a yellow square crossing a blue ground, in VP9 since Playwright's Chromium has no H.264.
const VIDEO = readFileSync("e2e/videos/upright.webm").toString("base64");
const STILL = readFileSync("e2e/videos/upright-still.jpg").toString("base64");
export const CLIP_SECONDS = 3;

export async function signedInHost(browser: Browser, email: string): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', '${email}', ${Date.now() + 60 * 60 * 1000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  return context.newPage();
}

// Videos come with a paid plan; new events start free.
export async function createPaidEvent(host: Page, name: string): Promise<string> {
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;
  runSql(`UPDATE events SET plan = 'guests_25' WHERE share_token = '${path.split("/").pop()}'`);
  return path;
}

// The app keeps one copy of the same file, so each original gets a different ending. The copy that plays stays as it is.
function distinctEnding(): string {
  return randomBytes(8).toString("base64");
}

// Sends a clip the way the picker does, from a page that is already on the event and has a name.
export async function addClip(page: Page, path: string): Promise<string> {
  const id = await page.evaluate(
    async ({ path, video, ending, still, durationMs }) => {
      const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const answered = async (response: Response) => {
        if (!response.ok) throw new Error(`${response.url} answered ${response.status}: ${await response.text()}`);
        return response.json();
      };
      const clip = bytesOf(video);
      const original = new Blob([clip, bytesOf(ending)]);
      const picture = new File([bytesOf(still)], "still.jpg", { type: "image/jpeg" });
      const form = new FormData();
      const fields = { type: "video/webm", original_bytes: String(original.size), clip_bytes: String(clip.length), duration_ms: String(durationMs), width: "180", height: "320", album: "" };
      for (const [name, value] of Object.entries(fields)) form.append(name, value);
      form.append("thumb", picture);
      form.append("display", picture);
      const { id } = await answered(await fetch(`${path}/clips`, { method: "POST", body: form }));
      const { etag: sent } = await answered(await fetch(`${path}/clips/${id}/original/1`, { method: "PUT", body: original }));
      const { etag: copy } = await answered(await fetch(`${path}/clips/${id}/clip/1`, { method: "PUT", body: clip }));
      await answered(await fetch(`${path}/clips/${id}`, { method: "POST", body: JSON.stringify({ original: [sent], clip: [copy] }) }));
      return id as string;
    },
    { path, video: VIDEO, ending: distinctEnding(), still: STILL, durationMs: CLIP_SECONDS * 1000 },
  );
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  return id;
}

export async function addClips(page: Page, path: string, count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) ids.push(await addClip(page, path));
  return ids;
}

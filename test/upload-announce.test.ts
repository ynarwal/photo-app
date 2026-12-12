import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const TOKEN = "e6".repeat(16);

type Driver = { spoken: string[]; shown: string[]; step: (finished: number, total: number) => void };

async function loadStatus(): Promise<Driver> {
  await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind("h@example.com", "Announce", "2026-06-01", TOKEN, Date.now())
    .run();
  const page = await (await exports.default.fetch(`https://example.com/e/${TOKEN}`, { headers: { cookie: "guest_name=Cleo" } })).text();
  expect(page).toContain('id="upload-announce"');
  const start = page.indexOf("const uploadAnnounce");
  const end = page.indexOf("const UNSENT_STORE");
  const source = page.slice(start, end);

  const spoken: string[] = [];
  const shown: string[] = [];
  const element = (log: string[]) => ({
    hidden: true,
    text: "",
    get textContent() { return this.text; },
    set textContent(value: string) { this.text = value; log.push(value); },
    replaceChildren() {},
  });
  const document = { getElementById: () => element(spoken), createElement: () => ({ addEventListener() {} }) };
  const status = element(shown);
  const body = `let total = 0, finished = 0, failed = 0, blocked = 0, hideStatusTimer = 0; const unsent = [];
    const SUCCESS_STATUS_MS = 4000; function retryItem() {}
    ${source}
    return (f, t) => { finished = f; total = t; showStatus(); };`;
  const step = new Function("document", "status", body)(document, status) as Driver["step"];
  return { spoken, shown, step };
}

it("announces only at the start, every quarter and the end of a 20 photo upload", async () => {
  const { spoken, shown, step } = await loadStatus();
  for (let done = 0; done < 20; done++) step(done, 20);
  step(20, 20);
  expect(shown).toHaveLength(21);
  expect(spoken).toEqual(["Uploading 1 of 20", "Uploading 6 of 20", "Uploading 11 of 20", "Uploading 16 of 20", "All 20 uploaded"]);
});

it("warns before leaving while photos are uploading and stops when done", async () => {
  const { step } = await loadStatus();
  const target = globalThis as { onbeforeunload?: unknown };
  step(0, 2);
  expect(typeof target.onbeforeunload).toBe("function");
  step(2, 2);
  expect(target.onbeforeunload).toBeNull();
});

it("announces a single photo at the start and the end", async () => {
  const { spoken, step } = await loadStatus();
  step(0, 1);
  step(1, 1);
  expect(spoken).toEqual(["Uploading 1 of 1", "All 1 uploaded"]);
});

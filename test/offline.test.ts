import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://example.com";
const TOKEN = "f0".repeat(16);
const EVENT_NAME = "Offline Secret Wedding";

type WorkerEvent = { waitUntil(work: Promise<unknown>): void; request: { mode: string; url: string }; preloadResponse: Promise<Response | undefined>; respondWith(answer: Promise<Response>): void };

// Runs the served worker script against caches kept in memory and this app as the network.
async function startWorker(oldCaches: string[]) {
  const stores = new Map<string, Map<string, Response>>(oldCaches.map((name) => [name, new Map()]));
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  let isOnline = true;
  let isPreloading = false;
  const fetched: string[] = [];
  const network = async (target: string | { url: string }) => {
    fetched.push(new URL(typeof target === "string" ? target : target.url, ORIGIN).pathname);
    if (!isOnline) throw new TypeError("Failed to fetch");
    return exports.default.fetch(new URL(typeof target === "string" ? target : target.url, ORIGIN).href);
  };
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    const add = async (path: string) => {
      const res = await network(path);
      if (!res.ok) throw new TypeError(`Couldn't save ${path}`);
      store.set(path, res);
    };
    return { add, addAll: (paths: string[]) => Promise.all(paths.map(add)), match: async (path: string) => store.get(path)?.clone() };
  };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) };
  const registration = { navigationPreload: { enable: async () => void (isPreloading = true) } };
  const self = { registration, skipWaiting: () => {}, location: { origin: ORIGIN }, addEventListener: (name: string, run: (event: WorkerEvent) => void) => listeners.set(name, run) };
  const script = await (await exports.default.fetch(`${ORIGIN}/sw.js`)).text();
  new Function("self", "caches", "fetch", script)(self, caches, network);

  async function lifecycle(name: string): Promise<void> {
    const work: Promise<unknown>[] = [];
    listeners.get(name)?.({ waitUntil: (p) => work.push(p), request: { mode: "", url: "" }, preloadResponse: Promise.resolve(undefined), respondWith: () => {} });
    await Promise.all(work);
  }
  function request(path: string, mode: string, preloadResponse: Promise<Response | undefined> = Promise.resolve(undefined)): Promise<Response> | undefined {
    let answer: Promise<Response> | undefined;
    listeners.get("fetch")!({ waitUntil: () => {}, request: { mode, url: ORIGIN + path }, preloadResponse, respondWith: (p) => (answer = p) });
    return answer;
  }
  await lifecycle("install");
  return { stores, fetched, isPreloading: () => isPreloading, activate: () => lifecycle("activate"), request, goOffline: () => (isOnline = false) };
}

describe("offline page", () => {
  it("shows the band, the offline message and the upload promise", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/offline`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('<header class="band"><a class="wordmark" href="/">everyone<span class="wm-dot">.</span>camera</a></header>');
    expect(body).toContain("You’re offline");
    expect(body).toContain("Your photos will upload when you’re back online");
    expect(body).toContain("Your photos will upload when you’re back online and open the event again.");
  });

  it("contains no event name or photo URL, even when events exist", async () => {
    const row = await env.DB.prepare(
      "INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
      .bind("offline@example.com", EVENT_NAME, "2026-06-01", TOKEN, Date.now())
      .first<{ id: number }>();
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("ffffffff-0000-0000-0000-000000000001", row!.id, "Ann", "image/jpeg", Date.now())
      .run();
    const body = await (await exports.default.fetch(`${ORIGIN}/offline`)).text();
    expect(body).not.toContain(EVENT_NAME);
    expect(body).not.toContain(TOKEN);
    expect(body).not.toMatch(/\/photos\/|<img/);
  });

  it("is served by a worker that falls back to it only for page loads", async () => {
    const res = await exports.default.fetch(`${ORIGIN}/sw.js`);
    expect(res.headers.get("content-type")).toContain("javascript");
    const script = await res.text();
    expect(script).toContain('cache.add("/offline")');
    expect(script).toContain('"navigate"');
  });

  it("is saved with its stylesheet and font, and nothing else, and a new version drops the old one", async () => {
    const worker = await startWorker(["offline-v1"]);
    const stylesheet = /<link rel="stylesheet" href="([^"]+)">/.exec(await (await exports.default.fetch(`${ORIGIN}/offline`)).text())![1]!;
    expect([...worker.stores.keys()]).toEqual(["offline-v1", expect.stringMatching(/^offline-[0-9a-f]{8}$/)]);
    await worker.activate();
    expect(worker.stores.size).toBe(1);
    const [saved] = worker.stores.values();
    expect([...saved!.keys()].sort()).toEqual([stylesheet, "/fonts/albert-sans-variable.woff2", "/offline"].sort());
  });

  it("answers with the saved page, stylesheet and font when there is no network, and leaves event requests alone", async () => {
    const worker = await startWorker([]);
    worker.goOffline();
    const page = await (await worker.request(`/e/${TOKEN}`, "navigate"))!.text();
    expect(page).toContain("You’re offline");
    const stylesheet = /<link rel="stylesheet" href="([^"]+)">/.exec(page)![1]!;
    expect((await worker.request(stylesheet, "no-cors"))!.headers.get("content-type")).toContain("text/css");
    expect((await worker.request("/fonts/albert-sans-variable.woff2", "cors"))!.headers.get("content-type")).toBe("font/woff2");
    for (const path of [`/e/${TOKEN}?fragment=1`, `/e/${TOKEN}/slideshow/photos`, `/e/${TOKEN}/photos/p1/thumb`]) {
      expect(worker.request(path, "cors"), path).toBeUndefined();
    }
  });

  it("has the browser request pages while the worker starts, and uses that answer without a second request", async () => {
    const worker = await startWorker([]);
    await worker.activate();
    expect(worker.isPreloading()).toBe(true);
    worker.fetched.length = 0;
    const page = await worker.request("/privacy", "navigate", Promise.resolve(new Response("preloaded page")));
    expect(await page!.text()).toBe("preloaded page");
    expect(worker.fetched).toEqual([]);
  });

  it("fetches a page the browser didn't request early, such as a form post", async () => {
    const worker = await startWorker([]);
    worker.fetched.length = 0;
    expect((await worker.request("/privacy", "navigate"))!.status).toBe(200);
    expect(worker.fetched).toEqual(["/privacy"]);
  });

  it("shows the offline page when the browser's early request fails", async () => {
    const worker = await startWorker([]);
    const page = await worker.request("/privacy", "navigate", Promise.reject(new TypeError("Failed to fetch")));
    expect(await page!.text()).toContain("You’re offline");
  });

  it("is registered from the event page", async () => {
    await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind("offline@example.com", EVENT_NAME, "2026-06-01", TOKEN, Date.now())
      .run();
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}`);
    const page = await res.text();
    const src = /<script type="module" src="(\/assets\/offline\.[0-9a-f]+\.js)">/.exec(page)?.[1];
    expect(src).toBeDefined();
    const script = await (await exports.default.fetch(`${ORIGIN}${src}`)).text();
    expect(script).toContain("serviceWorker.register(\"/sw.js\")");
  });
});

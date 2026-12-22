import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

const ORIGIN = "https://example.com";

async function startWorker(openPages: { url: string; focus: () => void }[]) {
  const listeners = new Map<string, (event: object) => void>();
  const showNotification = vi.fn(async (_title: string, _options: object) => {});
  const openWindow = vi.fn(async () => {});
  const self = {
    location: { origin: ORIGIN },
    registration: { showNotification },
    clients: { matchAll: async () => openPages, openWindow },
    addEventListener: (name: string, run: (event: object) => void) => listeners.set(name, run),
  };
  new Function("self", await (await exports.default.fetch(`${ORIGIN}/sw.js`)).text())(self);
  const fire = async (name: string, event: object) => {
    const work: Promise<unknown>[] = [];
    listeners.get(name)!({ ...event, waitUntil: (p: Promise<unknown>) => work.push(p) });
    await Promise.all(work);
  };
  return { fire, showNotification, openWindow };
}

describe("the service worker", () => {
  it("shows a pushed notification, replacing the event's last one", async () => {
    const worker = await startWorker([]);
    const message = { title: "Ana’s wedding", body: "12 new photos", url: "/host/events/7", tag: "event-7" };
    await worker.fire("push", { data: { json: () => message } });
    expect(worker.showNotification).toHaveBeenCalledWith("Ana’s wedding", expect.objectContaining({ body: "12 new photos", tag: "event-7", renotify: true, data: { url: "/host/events/7" } }));
  });

  it("shows our icon unless the message names another or says there is none", async () => {
    const worker = await startWorker([]);
    const iconFor = async (extra: object) => {
      await worker.fire("push", { data: { json: () => ({ title: "Party", body: "1 new photo", url: "/e/a", tag: "a", ...extra }) } });
      return worker.showNotification.mock.lastCall;
    };
    expect(await iconFor({})).toMatchObject(["Party", { icon: "/icon-180.png" }]);
    expect(await iconFor({ icon: "/site-icons/1/x" })).toMatchObject(["Party", { icon: "/site-icons/1/x" }]);
    expect(await iconFor({ icon: null })).toMatchObject(["Party", { icon: undefined }]);
  });

  it("opens the event when tapped, or goes back to it when it is already open", async () => {
    const notification = { close: vi.fn(), data: { url: "/host/events/7" } };
    const closed = await startWorker([{ url: `${ORIGIN}/host/events/70`, focus: vi.fn() }]);
    await closed.fire("notificationclick", { notification });
    expect(closed.openWindow).toHaveBeenCalledWith("/host/events/7");
    expect(notification.close).toHaveBeenCalled();
    const page = { url: `${ORIGIN}/host/events/7`, focus: vi.fn() };
    const open = await startWorker([page]);
    await open.fire("notificationclick", { notification });
    expect(page.focus).toHaveBeenCalled();
    expect(open.openWindow).not.toHaveBeenCalled();
  });
});

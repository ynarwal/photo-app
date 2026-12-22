import { OFFLINE_PATH } from "../core/html";
import { ALBERT_FONT_PATH } from "../fonts";
import { hashText } from "./stylesheet";

// The service worker. It shows the notifications people turn on.
// It saves only the offline page, its stylesheet and its font, so it never stores event data:
// a saved event page would still open after the host revokes the link.
// The cache is named after the page, which links the hashed stylesheet, so a deploy that changes either saves both again.
export function offlineWorkerScript(offlineHtml: string): string {
  return `const CACHE = "offline-${hashText(offlineHtml)}";
const FONTS = ["${ALBERT_FONT_PATH}"];
const STYLESHEET = /\\/assets\\/styles\\.[0-9a-f]+\\.css/;
async function saved(path) {
  const cache = await caches.open(CACHE);
  return cache.match(path);
}
async function save() {
  const cache = await caches.open(CACHE);
  await cache.add("${OFFLINE_PATH}");
  const page = await cache.match("${OFFLINE_PATH}");
  const [stylesheet] = STYLESHEET.exec(await page.text());
  await cache.addAll([stylesheet, ...FONTS]);
}
async function dropOldCaches() {
  for (const name of await caches.keys()) {
    if (name !== CACHE) await caches.delete(name);
  }
}
async function preloadPages() {
  await self.registration.navigationPreload?.enable();
}
// The browser requests the page while this worker starts. Only a form post, or a browser without preload, needs a fetch here.
async function loadPage(event) {
  try {
    return (await event.preloadResponse) ?? (await fetch(event.request));
  } catch {
    return saved("${OFFLINE_PATH}");
  }
}
// A new version takes over at once, so a first notification never reaches one that can't show it.
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(save());
});
self.addEventListener("activate", (event) => event.waitUntil(Promise.all([dropOldCaches(), preloadPages()])));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate") {
    event.respondWith(loadPage(event));
    return;
  }
  const { origin, pathname } = new URL(request.url);
  const isOfflineAsset = origin === self.location.origin && (FONTS.includes(pathname) || STYLESHEET.test(pathname));
  if (isOfflineAsset) event.respondWith(saved(pathname).then((copy) => copy ?? fetch(request)));
});
self.addEventListener("push", (event) => {
  const { title, body, url, tag, icon = "/icon-180.png" } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, tag, renotify: true, icon: icon ?? undefined, data: { url } }));
});
async function openPage(url) {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = pages.find((page) => new URL(page.url).pathname === url);
  return open ? open.focus() : self.clients.openWindow(url);
}
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openPage(event.notification.data.url));
});
`;
}

import { OFFLINE_PATH } from "../core/html";
import { ALBERT_FONT_PATH } from "../fonts";
import { hashText } from "./stylesheet";

// The service worker. It saves only the offline page, its stylesheet and its font, so it never stores event data:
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
self.addEventListener("install", (event) => event.waitUntil(save()));
self.addEventListener("activate", (event) => event.waitUntil(dropOldCaches()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => saved("${OFFLINE_PATH}")));
    return;
  }
  const { origin, pathname } = new URL(request.url);
  const isOfflineAsset = origin === self.location.origin && (FONTS.includes(pathname) || STYLESHEET.test(pathname));
  if (isOfflineAsset) event.respondWith(saved(pathname).then((copy) => copy ?? fetch(request)));
});
`;
}

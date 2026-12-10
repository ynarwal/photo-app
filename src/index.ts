import { Hono } from "hono";
import { ICON_180_BASE64, ICON_512_BASE64 } from "./icons";
import { photoRoute } from "./photos";
import { landingPage } from "./pages/landing";
import { HOST_MANIFEST_PATH, createEvent, hostHome, hostRoute, newEventForm } from "./host";
import { EVENT_PATH_PATTERN, guestEvent } from "./event-page";
import { SLIDESHOW_PATH_PATTERN, slideshowRoute } from "./slideshow";
import { loginPage, logout, sendLoginEmail, sessionEmail, verifyLogin } from "./auth";
import { APP_NAME, THEME_DARK, badRequest, html, notFound } from "./html";
import {
  accessRoute,
  findEvent,
  guestId,
} from "./access";
import {
  DIGEST_PATH_PATTERN,
  EXTEND_PATH_PATTERN,
  UNSUBSCRIBE_PATH_PATTERN,
  extendEvent,
  runDigests,
  runExpiry,
  subscribeDigest,
  unsubscribeDigest,
} from "./expiry";

export { formatEventDate } from "./html";
export { eventStats } from "./host";
export { expirySheet, formatExpiry, runDigests, runExpiry } from "./expiry";

const GUEST_FACES_PATH_PATTERN = /^\/e\/([^/]+)\/faces$/;
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f4fd8"/><rect x="96" y="144" width="320" height="240" rx="36" fill="none" stroke="#fff" stroke-width="28"/><circle cx="196" cy="226" r="26" fill="#fff"/><path d="M112 352l96-92 64 60 48-44 80 76z" fill="#fff"/></svg>`;
const EVENT_MANIFEST_PATH_PATTERN = /^\/e\/([^/]+)\/manifest\.webmanifest$/;
const ICON_PATHS: Record<string, { type: string; body: () => BodyInit }> = {
  "/icon.svg": { type: "image/svg+xml", body: () => ICON_SVG },
  "/icon-180.png": { type: "image/png", body: () => base64Bytes(ICON_180_BASE64) },
  "/icon-512.png": { type: "image/png", body: () => base64Bytes(ICON_512_BASE64) },
};

function base64Bytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

function manifestResponse(name: string, startUrl: string, scope: string): Response {
  const manifest = {
    name,
    short_name: name,
    display: "standalone",
    start_url: startUrl,
    scope,
    theme_color: THEME_DARK,
    background_color: THEME_DARK,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-180.png", sizes: "180x180", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json" } });
}

async function eventManifest(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const path = `/e/${event.share_token}`;
  return manifestResponse(event.name, path, path);
}

async function setGuestFaces(request: Request, env: Env, token: string): Promise<Response> {
  if (request.method !== "POST") return notFound();
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const enabled = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(event.id).first();
  if (!enabled) return notFound();
  const gid = guestId(request, token);
  if (!gid) return badRequest("Open the event page first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const optin = data && typeof data === "object" && "optin" in data ? data.optin : null;
  if (typeof optin !== "boolean") return badRequest("Say whether to opt in.");
  const statement = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) VALUES (?, ?, ?) ON CONFLICT (event_id, guest_id) DO NOTHING").bind(event.id, gid, Date.now())
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = ? AND guest_id = ?").bind(event.id, gid);
  await statement.run();
  return new Response(null, { status: 204 });
}

async function legacyFetch(request: Request, env: Env): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    const iconRoute = request.method === "GET" ? ICON_PATHS[new URL(request.url).pathname] : undefined;
    if (iconRoute) return new Response(iconRoute.body(), { headers: { "content-type": iconRoute.type, "cache-control": "public, max-age=86400" } });
    if (route === `GET ${HOST_MANIFEST_PATH}`) return manifestResponse(APP_NAME, "/host", "/");
    const eventManifestMatch = EVENT_MANIFEST_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (eventManifestMatch && request.method === "GET") return eventManifest(env, eventManifestMatch[1]!);
    const hostResponse = await hostRoute(request, env);
    if (hostResponse) return hostResponse;
    const extendMatch =EXTEND_PATH_PATTERN.exec(new URL(request.url).pathname);
    if (extendMatch && request.method === "POST") return extendEvent(request, env, extendMatch[1]!);
    const url = new URL(request.url);
    const unsubscribeMatch = UNSUBSCRIBE_PATH_PATTERN.exec(url.pathname);
    if (unsubscribeMatch) return unsubscribeDigest(request, env, unsubscribeMatch[1]!);
    const blocked = await accessRoute(request, env, url.pathname);
    if (blocked) return blocked;
    const guestFacesMatch = GUEST_FACES_PATH_PATTERN.exec(url.pathname);
    if (guestFacesMatch) return setGuestFaces(request, env, guestFacesMatch[1]!);
    const digestMatch = DIGEST_PATH_PATTERN.exec(url.pathname);
    if (digestMatch) {
      const token = digestMatch[1]!;
      return subscribeDigest(request, env, await findEvent(token, env), guestId(request, token));
    }
    const slideshowMatch = SLIDESHOW_PATH_PATTERN.exec(url.pathname);
    if (slideshowMatch) return slideshowRoute(request, env, slideshowMatch);
    const photoResponse = await photoRoute(request, env, url);
    if (photoResponse) return photoResponse;
    const match = EVENT_PATH_PATTERN.exec(url.pathname);
    if (match) {
      const isNameSubmit = match[2] !== undefined;
      if (request.method === (isNameSubmit ? "POST" : "GET")) {
        return guestEvent(request, env, match[1]!, isNameSubmit);
      }
    }
    return html(landingPage((await sessionEmail(request, env)) !== null));
}

const app = new Hono<{ Bindings: Env }>();

app.get("/health", () => Response.json({ status: "ok" }));
app.get("/login", () => loginPage());
app.post("/login", (c) => sendLoginEmail(c.req.raw, c.env));
app.get("/login/verify", (c) => verifyLogin(c.req.raw, c.env));
app.get("/host", (c) => hostHome(c.req.raw, c.env));
app.get("/host/new", (c) => newEventForm(c.req.raw, c.env));
app.post("/host", (c) => createEvent(c.req.raw, c.env));
app.post("/logout", (c) => logout(c.req.raw, c.env));
app.all("*", (c) => legacyFetch(c.req.raw, c.env));

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runExpiry(env).then(() => runDigests(env)));
  },
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;

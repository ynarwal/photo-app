import { WRAPPERS, parseWrapper, renderPage, type Wrapper } from "./core/layout";
import { guestId } from "./core/event";
import { findEvent } from "./core/queries";
import { isRevealed, parseReveal, revealWaitingPage, seesEveryone } from "./reveal";
import { clientScriptUrl } from "./core/client-scripts";
import { WRAPPER_FONT_FACE, WRAPPER_FONT_PRELOAD, WRAPPER_FONT_STACK } from "./fonts";
import { DOCTYPE, SHARE_ORIGIN, notFound, qrSvg, raw, styleText } from "./core/html";
import { hasPaidFeatures } from "./plans";

export const SLIDESHOW_PATH_PATTERN = /^\/e\/([^/]+)\/slideshow(\/photos)?$/;

const SLIDESHOW_STYLES = `${WRAPPER_FONT_FACE}
html, body { margin: 0; height: 100%; background: #000; color: #fff; font-family: system-ui, sans-serif; overflow: hidden; }
#stage .slide { position: absolute; inset: 0; display: flex; justify-content: center; gap: 12px; }
#stage img { flex: 1 1 0; min-width: 0; height: 100%; object-fit: contain; opacity: 0; transition: opacity 0.8s; }
#stage img.on { opacity: 1; }
#stage .slide.zoom { animation: slide-zoom var(--slide-s, 6s) linear forwards; }
@keyframes slide-zoom { from { transform: scale(1); } to { transform: scale(1.06); } }
@media (prefers-reduced-motion: reduce) { #stage img { transition: none; } #stage .slide.zoom { animation: none; } }
#empty { position: fixed; inset: 0; z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3vh; background: var(--wrapper-fill); color: #fff; text-align: center; padding: 4vh 4vw; box-sizing: border-box; }
#empty[hidden] { display: none; }
#empty .name { margin: 0; font-family: ${WRAPPER_FONT_STACK}; font-weight: 800; font-size: 7vh; text-transform: uppercase; }
#empty .qr { width: min(48vh, 80vw); height: min(48vh, 80vw); background: #fff; border-radius: 16px; padding: 2vh; box-sizing: border-box; line-height: 0; }
#empty .qr svg { width: 100%; height: 100%; }
#empty .first { margin: 0; font-size: 5vh; font-weight: 700; }
#empty .waiting { margin: 0; font-size: 2.5vh; opacity: 0.85; }
#highlights-fallback { position: fixed; top: 24px; left: 50%; transform: translateX(-50%); margin: 0; padding: 6px 14px; background: rgba(0, 0, 0, 0.6); border-radius: 999px; font-size: 0.875rem; }
#highlights-fallback[hidden] { display: none; }
#corner { position: fixed; left: 24px; bottom: 24px; display: flex; flex-direction: column; align-items: flex-start; gap: 12px; max-width: 45vw; }
#credit { margin: 0; padding: 6px 12px; background: rgba(0, 0, 0, 0.6); border-radius: 999px; font-weight: 700; font-size: 0.8125rem; text-transform: uppercase; letter-spacing: 0.06em; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#credit[hidden] { display: none; }
#join { display: flex; align-items: center; gap: 20px; padding: 16px 20px; background: #111214; border: 1px solid #2a2c31; border-radius: 12px; }
#join .qr { flex: none; width: 160px; height: 160px; background: #fff; border-radius: 8px; padding: 8px; box-sizing: border-box; line-height: 0; }
#join .qr svg { width: 100%; height: 100%; }
#join .name { margin: 0 0 8px; font-family: ${WRAPPER_FONT_STACK}; font-weight: 800; font-size: 1.375rem; text-transform: uppercase; overflow-wrap: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
#join .hint { margin: 0; font-size: 1.125rem; }
#join .title { display: flex; align-items: flex-start; gap: 12px; margin: 0 0 8px; }
#join .title .name { margin: 0; min-width: 0; }
#frame-counter { flex: none; padding: 6px 10px; border-radius: 6px; background: #000; color: #ffd23f; font: 700 1.125rem/1 ui-monospace, "SF Mono", "Roboto Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
#frame-counter[hidden] { display: none; }
#card { position: fixed; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4vh; background: #000; text-align: center; padding: 4vh 4vw; box-sizing: border-box; }
#card[hidden] { display: none; }
#card .name { margin: 0; font-family: ${WRAPPER_FONT_STACK}; font-weight: 800; font-size: 6vh; text-transform: uppercase; }
#card .qr { width: min(55vh, 80vw); height: min(55vh, 80vw); background: #fff; border-radius: 16px; padding: 2vh; box-sizing: border-box; line-height: 0; }
#card .qr svg { width: 100%; height: 100%; }
#card .scan { margin: 0; font-size: 5vh; font-weight: 700; }
#controls { position: fixed; left: 0; right: 0; bottom: 24px; display: flex; justify-content: center; gap: 12px; transition: opacity 0.3s; }
#controls[hidden] { display: flex; opacity: 0; pointer-events: none; }
body:has(#controls[hidden]) { cursor: none; }
#controls button, #controls a, #controls select { font: inherit; color: #fff; background: rgba(28, 29, 33, 0.85); border: 1px solid #2a2c31; border-radius: 999px; padding: 12px 20px; text-decoration: none; }`;

export async function slideshowRoute(request: Request, env: Env, match: RegExpExecArray): Promise<Response> {
  if (request.method !== "GET") return notFound();
  return match[2] ? slideshowPhotos(request, env, match[1]!) : slideshowPage(env, match[1]!);
}

// Also the guest page's "new photos" check, so it follows the same reveal rule as the grid.
async function slideshowPhotos(request: Request, env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const reveal = parseReveal(event);
  const everyone = await seesEveryone(request, env, event);
  // `?after=<photo id>` lists only photos newer than that one; an unknown id gets the full list.
  const afterId = new URL(request.url).searchParams.get("after") ?? "";
  const anchor = afterId === "" ? null : await env.DB.prepare("SELECT created_at, rowid AS row FROM photos WHERE id = ? AND event_id = ?").bind(afterId, event.id).first<{ created_at: number; row: number }>();
  const rows = await env.DB.prepare("SELECT id, guest_name, album_id, created_at, taken_at, starred_at, width, height FROM photos WHERE event_id = ? AND approved = 1 AND ((? = 1 AND held = 0) OR guest_id = ? OR id IN (SELECT photo_id FROM photo_uploaders WHERE guest_id = ?)) AND (? = 0 OR (created_at, rowid) > (?, ?)) ORDER BY created_at, rowid")
    .bind(event.id, everyone ? 1 : 0, guestId(request, token), guestId(request, token), anchor ? 1 : 0, anchor?.created_at ?? 0, anchor?.row ?? 0)
    .all<{ id: string; guest_name: string; album_id: number | null; created_at: number; taken_at: number | null; starred_at: number | null; width: number | null; height: number | null }>();
  // `reveal` is the event's setting, not the viewer's: the venue screen keeps the surprise even when a host is signed in.
  const body = { ids: rows.results.map((r) => r.id), starred: rows.results.filter((r) => r.starred_at !== null).map((r) => r.id),photos: rows.results.map((r) => ({ id: r.id, name: r.guest_name, album: r.album_id === null ? "" : String(r.album_id), at: r.created_at, ...(r.taken_at !== null ? { taken: r.taken_at } : {}),...(r.width && r.height ? { w: r.width, h: r.height } : {}) })), reveal, revealed: isRevealed(reveal) };
  const text = JSON.stringify(body);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const etag = `"${[...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("")}"`;
  const headers = { "cache-control": "no-cache", etag, vary: "cookie" };
  const sentTags = (request.headers.get("if-none-match") ?? "").split(",").map((t) => t.trim());
  if (sentTags.includes(etag)) return new Response(null, { status: 304, headers });
  return new Response(text, { headers: { ...headers, "content-type": "application/json" } });
}

async function slideshowPage(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event || !hasPaidFeatures(event.plan)) return notFound();
  const base = `/e/${event.share_token}`;
  const hint = event.just_me === 1 ? "Scan to see the photos" : "Scan to add your photos";
  const reveal = parseReveal(event);
  if (!isRevealed(reveal)) return revealWaitingPage(event, reveal, hint);
  const albums = await env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(event.id).all<{ id: number; name: string }>();
  return slideshowDocument({ name: event.name, base, joinUrl: `${SHARE_ORIGIN}/e/${event.share_token}`, hint, wrapper: parseWrapper(event.wrapper), samplePhotoIds: null, albums: albums.results });
}

type SlideshowDocumentProps = {
  name: string;
  base: string;
  joinUrl: string;
  hint: string;
  wrapper: Wrapper;
  samplePhotoIds: string[] | null;
  albums?: { id: number; name: string }[];
};

// With `samplePhotoIds` the page plays those photos and never polls: it is the sample event, which saves nothing.
export function slideshowDocument(p: SlideshowDocumentProps): Promise<Response> {
  const styles = `${SLIDESHOW_STYLES}\n:root { --wrapper-fill: ${WRAPPERS[p.wrapper].fill}; }\n#join { border-left: 8px solid ${WRAPPERS[p.wrapper].fill}; }`;
  const isSample = p.samplePhotoIds !== null;
  const albums = p.albums ?? [];
  return renderPage(
    <>
      {raw(DOCTYPE)}
      <html lang="en" data-base={p.base} data-sample-ids={p.samplePhotoIds?.join(",")}>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="referrer" content="no-referrer" />
          <meta name="robots" content={isSample ? "noindex" : "noindex, nofollow"} />
          <title>{p.name}</title>
          {raw(WRAPPER_FONT_PRELOAD)}
          <style>{raw(styleText(styles))}</style>
        </head>
        <body>
          <div id="stage">
            <div class="slide"></div>
            <div class="slide"></div>
          </div>
          <div id="empty" hidden>
            <p class="name">{p.name}</p>
            <div class="qr">{raw(qrSvg(p.joinUrl))}</div>
            <p class="first">Be the first to add a photo</p>
            <p class="waiting">Waiting for photos…</p>
          </div>
          <p id="highlights-fallback" hidden>
            No highlights yet, so showing all photos.
          </p>
          <div id="corner">
            <p id="credit" hidden></p>
            <div id="join">
              <div class="qr">{raw(qrSvg(p.joinUrl))}</div>
              <div>
                <div class="title">
                  <p class="name">{p.name}</p>
                  <span id="frame-counter" role="img" aria-label="0 photos" hidden>
                    000
                  </span>
                </div>
                <p class="hint">{p.hint}</p>
              </div>
            </div>
          </div>
          <div id="card" hidden>
            <p class="name">{p.name}</p>
            <div class="qr">{raw(qrSvg(p.joinUrl))}</div>
            <p class="scan">{p.hint}</p>
          </div>
          <div id="controls" hidden>
            <button type="button" id="pause">
              Pause
            </button>
            <button type="button" id="next">
              Next
            </button>
            <button type="button" id="names" aria-pressed="true">
              Names: on
            </button>
            <button type="button" id="highlights" aria-pressed="false">
              Highlights only: off
            </button>
            <select id="speed" aria-label="Seconds per photo">
              <option value="5">5 seconds</option>
              <option value="6" selected>
                6 seconds
              </option>
              <option value="8">8 seconds</option>
              <option value="12">12 seconds</option>
            </select>
            {albums.length > 0 ? (
              <select id="album" aria-label="Album">
                <option value="">All photos</option>
                {albums.map((a) => (
                  <option value={String(a.id)}>{a.name}</option>
                ))}
              </select>
            ) : null}
            <a id="exit" href={isSample ? "/demo" : p.base}>
              Exit
            </a>
          </div>
          <script type="module" src={clientScriptUrl("slideshow")}></script>
        </body>
      </html>
    </>,
  );
}

import { findEvent } from "./access";
import { SHARE_ORIGIN, escapeHtml, html, notFound, qrSvg } from "./html";

export const SLIDESHOW_PATH_PATTERN = /^\/e\/([^/]+)\/slideshow(\/photos)?$/;

const SLIDESHOW_STYLES = `html, body { margin: 0; height: 100%; background: #000; color: #fff; font-family: system-ui, sans-serif; overflow: hidden; }
#stage img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; opacity: 0; transition: opacity 0.8s; }
#stage img.on { opacity: 1; }
#empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; }
#empty[hidden] { display: none; }
#join { position: fixed; left: 24px; bottom: 24px; display: flex; align-items: center; gap: 20px; padding: 16px 20px; background: #111214; border: 1px solid #2a2c31; border-radius: 12px; max-width: 45vw; }
#join .qr { flex: none; width: 160px; height: 160px; background: #fff; border-radius: 8px; padding: 8px; box-sizing: border-box; line-height: 0; }
#join .qr svg { width: 100%; height: 100%; }
#join .name { margin: 0 0 8px; font-family: "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif; font-weight: 800; font-size: 1.375rem; text-transform: uppercase; overflow-wrap: anywhere; }
#join .hint { margin: 0; font-size: 1.125rem; }
#controls { position: fixed; left: 0; right: 0; bottom: 24px; display: flex; justify-content: center; gap: 12px; transition: opacity 0.3s; }
#controls[hidden] { display: flex; opacity: 0; pointer-events: none; }
#controls button, #controls a { font: inherit; color: #fff; background: rgba(28, 29, 33, 0.85); border: 1px solid #2a2c31; border-radius: 999px; padding: 12px 20px; text-decoration: none; }`;

const SLIDESHOW_SCRIPT = `
const SLIDE_MS = 6000, POLL_MS = 20000, HIDE_MS = 4000;
const imgs = document.querySelectorAll("#stage img");
const controls = document.getElementById("controls");
const known = new Set();
let loop = [], fresh = [], pos = 0, front = 0, paused = false, timer = null, hideTimer = null, started = false;
async function poll() {
  try {
    const res = await fetch(BASE + "/slideshow/photos", { cache: "no-store" });
    if (!res.ok) return;
    const { ids } = await res.json();
    for (const id of ids) {
      if (known.has(id)) continue;
      known.add(id);
      loop.push(id);
      if (started) fresh.push(id);
    }
    if (!started && loop.length) { started = true; document.getElementById("empty").hidden = true; advance(); }
  } catch {}
}
function advance() {
  clearTimeout(timer);
  const id = fresh.length ? fresh.shift() : loop[pos++ % loop.length];
  const back = imgs[1 - front];
  back.onload = () => { back.classList.add("on"); imgs[front].classList.remove("on"); front = 1 - front; };
  back.src = BASE + "/photos/" + id + "/original";
  if (!paused) timer = setTimeout(advance, SLIDE_MS);
}
function showControls() {
  controls.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { controls.hidden = true; }, HIDE_MS);
}
function togglePause() {
  paused = !paused;
  document.getElementById("pause").textContent = paused ? "Play" : "Pause";
  if (paused) clearTimeout(timer); else if (started) timer = setTimeout(advance, SLIDE_MS);
}
document.addEventListener("click", (e) => { if (!controls.contains(e.target)) showControls(); });
document.addEventListener("keydown", (e) => {
  showControls();
  if (e.key === "ArrowRight" && started) advance();
  if (e.key === " ") togglePause();
});
document.getElementById("pause").onclick = () => { togglePause(); showControls(); };
document.getElementById("next").onclick = () => { if (started) advance(); showControls(); };
async function keepAwake() {
  try { if (navigator.wakeLock && document.visibilityState === "visible") await navigator.wakeLock.request("screen"); } catch {}
}
document.addEventListener("visibilitychange", keepAwake);
document.addEventListener("click", () => {
  if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
}, { once: true });
keepAwake();
poll();
setInterval(poll, POLL_MS);`;

export async function slideshowRoute(request: Request, env: Env, match: RegExpExecArray): Promise<Response> {
  if (request.method !== "GET") return notFound();
  return match[2] ? slideshowPhotos(env, match[1]!) : slideshowPage(env, match[1]!);
}

async function slideshowPhotos(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const rows = await env.DB.prepare("SELECT id, guest_name FROM photos WHERE event_id = ? AND approved = 1 ORDER BY created_at, rowid").bind(event.id).all<{ id: string; guest_name: string }>();
  return Response.json({ ids: rows.results.map((r) => r.id), photos: rows.results.map((r) => ({ id: r.id, name: r.guest_name })) }, { headers: { "cache-control": "no-store" } });
}

async function slideshowPage(env: Env, token: string): Promise<Response> {
  const event = await findEvent(token, env);
  if (!event) return notFound();
  const base = `/e/${event.share_token}`;
  return html(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escapeHtml(event.name)}</title>
<style>${SLIDESHOW_STYLES}</style></head>
<body>
<div id="stage"><img alt=""><img alt=""></div>
<p id="empty">Waiting for photos…</p>
<div id="join">
<div class="qr">${qrSvg(`${SHARE_ORIGIN}/e/${event.share_token}`)}</div>
<div><p class="name">${escapeHtml(event.name)}</p><p class="hint">Scan to add your photos</p></div>
</div>
<div id="controls" hidden>
<button type="button" id="pause">Pause</button>
<button type="button" id="next">Next</button>
<a id="exit" href="${base}">Exit</a>
</div>
<script>const BASE = "${base}";${SLIDESHOW_SCRIPT}</script>
</body>
</html>`);
}

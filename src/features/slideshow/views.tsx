import { renderPage } from "../../core/layout";
import { clientScriptUrl } from "../../core/client-scripts";
import { ALBERT_FONT_FACE, ALBERT_FONT_STACK, ALUMNI_FONT_FACE, ALUMNI_FONT_STACK, JETBRAINS_MONO_FONT_FACE, JETBRAINS_MONO_FONT_STACK } from "../../fonts";
import { DOCTYPE, ALBERT_FONT_PRELOAD, iconLinks, VIEWPORT_META, qrSvg, raw, styleText } from "../../core/html";
import { RADII, SURFACES, mixColours, type Theme } from "../../core/theme";
import { themeFonts } from "../../core/theme-css";

const SLIDESHOW_STYLES = `${ALBERT_FONT_FACE}
${ALUMNI_FONT_FACE}
${JETBRAINS_MONO_FONT_FACE}
:root { --controls-height: 72px; }
html, body { margin: 0; height: 100%; background: #000000; color: #e8e8e8; font-family: ${ALBERT_FONT_STACK}; overflow: hidden; }
#stage { position: absolute; inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
#stage .slide { position: absolute; inset: 0; display: flex; justify-content: center; gap: 12px; }
#stage img { flex: 1 1 0; min-width: 0; height: 100%; object-fit: contain; opacity: 0; transition: opacity 0.8s; }
#stage img.on { opacity: 1; }
#stage .slide.zoom { animation: slide-zoom var(--slide-s, 6s) linear forwards; }
@keyframes slide-zoom { from { transform: scale(1); } to { transform: scale(1.06); } }
@media (prefers-reduced-motion: reduce) { #stage img { transition: none; } #stage .slide.zoom { animation: none; } }
#empty { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3vh; background: #000000; color: #e8e8e8; text-align: center; padding: calc(max(4vh, var(--controls-height)) + env(safe-area-inset-top)) calc(4vw + env(safe-area-inset-right)) calc(4vh + env(safe-area-inset-bottom)) calc(4vw + env(safe-area-inset-left)); box-sizing: border-box; }
#empty[hidden], #empty:not([hidden]) ~ #corner { display: none; }
#empty .name { margin: 0; max-width: 100%; font-family: ${ALUMNI_FONT_STACK}; font-weight: 300; font-size: max(34px, min(9vh, 13vw)); line-height: 1.04; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#empty .qr { width: min(48vh, 80vw); height: min(48vh, 80vw); background: #ffffff; border-radius: 0.74vh; padding: 2vh; box-sizing: border-box; line-height: 0; }
#empty .qr svg { width: 100%; height: 100%; }
#empty .first { margin: 0; font-size: 4vh; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
#empty .waiting { margin: 0; font-size: 2.4vh; font-weight: 400; color: #b4b4b4; }
#empty .starts { margin: 0; font-size: 2.4vh; font-weight: 400; color: #b4b4b4; }
:root:not([data-stage]) #empty .starts, :root[data-stage] #empty .waiting, :root:not([data-stage="waiting"]) #empty .later, :root[data-stage="waiting"] #empty .first { display: none; }
:root[data-stage="waiting"] #empty .starts { font-size: 4vh; font-weight: 600; letter-spacing: -0.02em; color: inherit; text-wrap: balance; }
:root[data-stage="waiting"] #empty .later { margin: 0; font-size: 2.4vh; color: #b4b4b4; }
#highlights-fallback { margin: 0; padding: 1vh 2vh; background: rgba(58, 58, 58, 0.92); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-radius: 999px; color: #e8e8e8; font-size: 2vh; font-weight: 600; }
#highlights-fallback[hidden] { display: none; }
#corner { position: fixed; left: 4.4vh; bottom: 4.4vh; display: flex; flex-direction: column; align-items: flex-start; gap: 1.2vh; max-width: 45vw; }
#corner { margin: 0 0 env(safe-area-inset-bottom) env(safe-area-inset-left); }
@media (orientation: portrait) { #corner { max-width: calc(100vw - 8.8vh); } }
#credit { margin: 0; padding: 0.9vh 1.8vh; background: rgba(58, 58, 58, 0.92); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border-radius: 999px; color: #e8e8e8; font-weight: 600; font-size: 2.04vh; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#credit[hidden] { display: none; }
#join { display: flex; align-items: center; gap: 2.2vh; padding: 2.2vh; background: #1f1f1f; border-radius: 1.5vh; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2), 0 6px 12px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24); max-width: 100%; box-sizing: border-box; }
#join > :last-child { min-width: 0; }
#join .qr { flex: none; width: 15vh; height: 15vh; background: #ffffff; border-radius: 0.74vh; padding: 1vh; box-sizing: border-box; line-height: 0; }
#join .qr svg { width: 100%; height: 100%; }
#join .name { margin: 0; font-family: ${ALUMNI_FONT_STACK}; font-weight: 300; font-size: max(28px, 5.9vh); line-height: 1.04; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#join .hint { margin: 0; font-size: 2.5vh; font-weight: 600; line-height: 1.25; letter-spacing: -0.01em; }
#join .title { display: flex; align-items: center; gap: 1.2vh; margin: 0 0 1vh; min-width: 0; }
#join .title .name { min-width: 0; }
#join .title .logo { flex: none; display: block; max-width: 10vh; max-height: 4vh; width: auto; height: auto; border-radius: 0.6vh; object-fit: contain; }
#empty .logo, #card .logo { display: block; max-width: 40vw; max-height: 7vh; width: auto; height: auto; border-radius: 0.6vh; object-fit: contain; }
@media (orientation: portrait) and (max-width: 599px) {
  #corner { left: 16px; bottom: 16px; max-width: calc(100vw - 32px); }
  #join .qr { width: 12vh; height: 12vh; }
  #join .name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 28px; white-space: normal; overflow-wrap: anywhere; }
}
#frame-counter { flex: none; color: #b4b4b4; font-family: ${JETBRAINS_MONO_FONT_STACK}; font-weight: 500; font-size: 2.1vh; line-height: 1; font-variant-numeric: tabular-nums; }
#frame-counter[hidden] { display: none; }
#card { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4vh; background: #000000; text-align: center; padding: calc(max(4vh, var(--controls-height)) + env(safe-area-inset-top)) calc(4vw + env(safe-area-inset-right)) calc(4vh + env(safe-area-inset-bottom)) calc(4vw + env(safe-area-inset-left)); box-sizing: border-box; }
#card[hidden] { display: none; }
#card .name { margin: 0; max-width: 100%; font-family: ${ALUMNI_FONT_STACK}; font-weight: 300; font-size: max(34px, min(9vh, 13vw)); line-height: 1.04; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#card .qr { width: min(55vh, 80vw); height: min(55vh, 80vw); background: #ffffff; border-radius: 0.74vh; padding: 2vh; box-sizing: border-box; line-height: 0; }
#card .qr svg { width: 100%; height: 100%; }
#card .scan { margin: 0; font-size: 4vh; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
:is(#empty, #card) > * { flex: none; }
:is(#empty, #card) > .qr { flex: 0 1 auto; min-height: 0; width: auto; aspect-ratio: 1; }
:is(#empty, #card):not([hidden]) ~ #overhead #highlights-fallback { display: none; }
#overhead { position: fixed; inset: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: calc(16px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) 0 calc(16px + env(safe-area-inset-left)); pointer-events: none; }
#controls { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; pointer-events: auto; transition: opacity 0.3s; }
#controls[hidden] { display: flex; opacity: 0; pointer-events: none; }
body:has(#controls[hidden]) { cursor: none; }
#controls button, #controls a, #controls select { font: inherit; font-size: 15px; font-weight: 600; min-height: 44px; box-sizing: border-box; color: #e8e8e8; background: rgba(58, 58, 58, 0.92); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 3px; padding: 0 18px; text-decoration: none; }
#controls a { display: inline-flex; align-items: center; }
#controls #album { max-width: 200px; text-overflow: ellipsis; }
#controls :focus-visible { outline: 2px solid #e8e8e8; outline-offset: 2px; }
@media (max-width: 960px) { #controls :is(button, a, select) { font-size: 14px; padding: 0 10px; } }
@media (max-width: 820px) { :root { --controls-height: 124px; } }
@media (max-width: 480px) { :root { --controls-height: 176px; } }`;

export type SlideshowDocumentProps = {
  name: string;
  base: string;
  joinUrl: string;
  hint: string;
  // The tab's title, when it isn't just the event's name.
  title?: string;
  fill: string | null;
  samplePhotoIds: string[] | null;
  albums?: { id: number; name: string }[];
  logoSrc?: string | null;
  // A company's icon in place of ours.
  icon?: string | null;
  // A company's screen CSS, after ours.
  css?: string;
  // Until the event starts, when it does, and whether it still takes try-out photos.
  beforeStart?: { stage: "trying" | "waiting"; words: string } | null;
};

// The venue screen, the slideshow and the page before its reveal, in the company's dark colours, corners and fonts.
// Text sits only on the background and the surfaces the theme's parser checks it on, and the QR codes stay on white.
export function screenThemeCss(theme: Theme, siteId: number): string {
  const { background, text, mutedText } = theme.colours.dark;
  const card = mixColours(background, text, SURFACES[1].towardText);
  const pill = mixColours(background, text, SURFACES[2].towardText);
  const radii = RADII[theme.corners];
  const fonts = themeFonts(theme, siteId);
  const pills = "#credit, #highlights-fallback, #controls button, #controls a, #controls select, #exit";
  return `${fonts.faces}html, body, #empty, #card { background: ${background}; color: ${text}; font-family: ${fonts.body}; }
#empty .name, #join .name, #card .name, main .name { font-family: ${fonts.heading}; }
#empty .waiting, #frame-counter, main .hint { color: ${mutedText}; }
#empty :is(.starts, .later) { color: ${mutedText}; }
:root[data-stage="waiting"] #empty .starts { color: ${text}; }
#join { background: ${card}; border-radius: ${radii.sheet}; }
#empty .qr, #join .qr, #card .qr, main .qr { border-radius: ${radii.control}; }
${pills} { color: ${text}; background: ${pill}; -webkit-backdrop-filter: none; backdrop-filter: none; border-color: color-mix(in srgb, ${text} 12%, transparent); border-radius: ${radii.button}; }
#controls :focus-visible, #exit:focus-visible { outline-color: ${text}; }`;
}

// With `samplePhotoIds` the page plays those photos and never polls: it is the sample event, which saves nothing.
export function slideshowDocument(p: SlideshowDocumentProps): Promise<Response> {
  const themeCss = p.css ? `\n${p.css}` : "";
  const brandLine = p.fill ? `\n:root { --wrapper-fill: ${p.fill}; }\n#empty, #join { border-top: 6px solid var(--wrapper-fill); }` : "";
  const styles = `${SLIDESHOW_STYLES}${brandLine}${themeCss}`;
  const isSample = p.samplePhotoIds !== null;
  const albums = p.albums ?? [];
  const logo = p.logoSrc ? <img class="logo" src={p.logoSrc} alt="" /> : null;
  return renderPage(
    <>
      {raw(DOCTYPE)}
      <html lang="en" data-base={p.base} data-sample-ids={p.samplePhotoIds?.join(",")} data-stage={p.beforeStart?.stage}>
        <head>
          <meta charset="utf-8" />
          {raw(VIEWPORT_META)}
          <meta name="referrer" content="no-referrer" />
          <meta name="robots" content={isSample ? "noindex" : "noindex, nofollow"} />
          <title>{p.title ?? p.name}</title>
          {raw(iconLinks(p.icon ?? null))}
          {raw(ALBERT_FONT_PRELOAD)}
          <style>{raw(styleText(styles))}</style>
        </head>
        <body>
          <div id="stage">
            <div class="slide"></div>
            <div class="slide"></div>
          </div>
          <div id="empty" hidden>
            {logo}
            <p class="name">{p.name}</p>
            <div class="qr">{raw(qrSvg(p.joinUrl))}</div>
            <p class="first">Be the first to add a photo</p>
            <p class="waiting">Waiting for photos…</p>
            {p.beforeStart ? <p class="starts">{p.beforeStart.words}</p> : null}
            {p.beforeStart ? <p class="later">Guests can add photos from the day before.</p> : null}
          </div>
          <div id="corner">
            <p id="credit" hidden></p>
            <div id="join">
              <div class="qr">{raw(qrSvg(p.joinUrl))}</div>
              <div>
                <div class="title">
                  {logo}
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
            {logo}
            <p class="name">{p.name}</p>
            <div class="qr">{raw(qrSvg(p.joinUrl))}</div>
            <p class="scan">{p.hint}</p>
          </div>
          <div id="overhead">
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
            <p id="highlights-fallback" hidden>
              No highlights yet, so showing all photos.
            </p>
          </div>
          <script type="module" src={clientScriptUrl("slideshow")}></script>
        </body>
      </html>
    </>,
  );
}

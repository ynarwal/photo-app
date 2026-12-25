import { clientScriptUrl } from "../../core/client-scripts";
import { homeLink, raw, type SafeHtml } from "../../core/html";
import { Layout, renderPage } from "../../core/layout";
import { NearbyScripts } from "../../pages/nearby-scripts";
import { SAMPLE_PHOTOS } from "../demo";

const TILE_COUNT = 40;
const TILES_ON_A_PHONE = 24;

// How many photos on the wall have developed when each page opens, and once its field is filled in.
const DEVELOPED = {
  asking: { from: 8, to: 32 },
  sent: { from: 32, to: TILE_COUNT },
  finishing: { from: TILE_COUNT, to: TILE_COUNT },
  stopped: { from: 8, to: 8 },
};

export type SignInStep = keyof typeof DEVELOPED;

type SignInPage = { step: SignInStep; title: string; heading?: string; lead: string; content: SafeHtml; status?: number };

export function renderSignInPage({ step, title, heading = title, lead, content, status = 200 }: SignInPage): Promise<Response> {
  return renderPage(
    <Layout title={title} css={SIGN_IN_CSS} bodyClass="host signin">
      <header>{raw(homeLink())}</header>
      <main>
        <h1>{heading}</h1>
        <p class="lead">{lead}</p>
        {raw(content)}
      </main>
      <PhotoWall step={step} />
      <NearbyScripts />
    </Layout>,
    status,
  );
}

// Spreads the first photos out in five columns and in six. 11 shares no factor with the tile count, so every tile gets a turn.
const TILES_BY_TURN = Array.from({ length: TILE_COUNT }, (_, turn) => (turn * 11 + 33) % TILE_COUNT);

function PhotoWall({ step }: { step: SignInStep }) {
  const { from, to } = DEVELOPED[step];
  return (
    <div class="wall" aria-hidden="true" data-from={from} data-to={to} data-nearby-script={clientScriptUrl("sign-in-wall")}>
      {Array.from({ length: TILE_COUNT }, (_, tile) => {
        const turn = TILES_BY_TURN.indexOf(tile);
        return (
          <span data-turn={turn} class={turn < from ? "developed" : undefined}>
            <img src={`/e/demo/photos/${photoOn(tile).id}/thumb`} alt="" loading="lazy" />
          </span>
        );
      })}
    </div>
  );
}

// Each run through the photos starts further along, so the same photo never sits right above itself.
function photoOn(tile: number) {
  const run = Math.floor(tile / SAMPLE_PHOTOS.length);
  return SAMPLE_PHOTOS[(tile * 7 + run * 4) % SAMPLE_PHOTOS.length] ?? SAMPLE_PHOTOS[0];
}

// On phones the form comes first, because Safari on an iPhone can leave a field lower down under the keyboard.
export const SIGN_IN_CSS = `
body.host.signin { --pad: 0px; display: grid; grid-template: "mark wall" auto "ask wall" 1fr / minmax(420px, 5fr) minmax(0, 7fr); min-height: 100vh; min-height: 100dvh; margin: 0; padding: 0; }
.signin > header { grid-area: mark; padding: calc(20px + env(safe-area-inset-top)) clamp(20px, 5vw, 72px) 0 calc(clamp(20px, 5vw, 72px) + env(safe-area-inset-left)); }
.signin .wordmark { color: var(--fg); }
body.host.signin > main { grid-area: ask; box-sizing: border-box; width: 100%; max-width: 420px; margin: auto; padding: 24px 20px calc(64px + env(safe-area-inset-bottom)); }
.signin h1 { margin: 0; color: var(--fg); font: 300 clamp(44px, 4.4vw, 64px)/1 var(--font-display); letter-spacing: normal; text-wrap: balance; }
.signin .lead { margin: 14px 0 0; color: var(--muted); font: 400 17px/1.5 var(--font); text-wrap: pretty; }
.signin .sent-to { margin: 20px 0 0; padding: 14px; border-radius: var(--radius-control); background: var(--surface-2); color: var(--fg); font: 500 16px/1.4 var(--mono); overflow-wrap: anywhere; }
.signin form { margin: 28px 0 0; }
.signin .sent-help { margin: 24px 0 0; color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; }
.signin .sent-note { margin: 12px 0 0; color: var(--fg); font: 600 15px/1.5 var(--font); }
.signin .sent-help ~ form { display: grid; gap: 8px; margin: 12px 0 0; }
.signin form label { margin: 0; color: var(--fg); font: 600 15px/1.4 var(--font); }
.signin form input { max-width: none; min-height: 52px; margin: 8px 0 0; font-size: 18px; }
.signin form input[name="code"] { font: 500 28px/1 var(--mono); letter-spacing: 0.24em; }
.signin form button { width: 100%; min-height: 52px; margin: 16px 0 0; border-radius: var(--radius-button); font: 600 17px/1 var(--font); }
.signin .sent-help ~ form button { margin: 0; }
.signin > main > p > a { color: var(--fg); font: 400 17px/1.5 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.signin > main > .lead + p:not(.sent-to) { margin: 16px 0 0; }
.wall { grid-area: wall; display: grid; grid-template-columns: repeat(5, 1fr); grid-auto-rows: 1fr; gap: 3px; min-height: 0; overflow: hidden; }
.wall span { position: relative; overflow: hidden; background: var(--surface-2); }
.wall img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: opacity 900ms var(--ease), filter 900ms var(--ease), transform 900ms var(--ease); }
.wall[data-scripted] span:not(.developed) img { opacity: 0.1; filter: grayscale(1) brightness(1.4); transform: scale(1.12); }
@media (prefers-reduced-motion: reduce) {
  .wall img { transition: opacity 200ms, filter 200ms; }
  .wall[data-scripted] span:not(.developed) img { transform: none; }
}
@media (max-width: 899px) {
  body.host.signin { grid-template: "mark" auto "ask" auto "wall" 1fr / minmax(0, 1fr); }
  .signin > header { padding: calc(8px + env(safe-area-inset-top)) 20px 0 calc(20px + env(safe-area-inset-left)); }
  body.host.signin > main { max-width: 440px; margin: 0 auto; padding-top: 20px; padding-bottom: 32px; }
  .signin form { margin-top: 20px; }
  .wall { grid-template-columns: repeat(6, 1fr); min-height: 120px; }
  .wall span:nth-child(n + ${TILES_ON_A_PHONE + 1}) { display: none; }
}
@media (max-height: 500px) {
  body.host.signin { grid-template: "mark" auto "ask" 1fr / minmax(0, 1fr); }
  body.host.signin > main { margin: 0 auto; }
  .wall { display: none; }
}
`;

import { sessionEmail } from "./auth";
import type { EventRow } from "./expiry";
import { badRequest, installHead, notFound, previewTags } from "./html";

export type Wrapper = "cobalt" | "forest" | "plum" | "rose" | "terracotta" | "ink";

export const WRAPPER_PATH_PATTERN = /^\/host\/events\/(\d+)\/wrapper$/;

// `fill` is the band and primary buttons; `deep` is the band's bottom edge.
export const WRAPPERS: Record<Wrapper, { label: string; fill: string; deep: string }> = {
  cobalt: { label: "Cobalt", fill: "#1f4fd8", deep: "#163a9e" },
  forest: { label: "Forest", fill: "#1f6b4a", deep: "#14503a" },
  plum: { label: "Plum", fill: "#6d2f7a", deep: "#4f1f59" },
  rose: { label: "Rose", fill: "#c2335f", deep: "#8f2347" },
  terracotta: { label: "Terracotta", fill: "#b4532a", deep: "#8a3d1d" },
  ink: { label: "Ink", fill: "#2b2f38", deep: "#14161b" },
};

export function parseWrapper(value: unknown): Wrapper {
  return typeof value === "string" && Object.hasOwn(WRAPPERS, value) ? (value as Wrapper) : "cobalt";
}

function isWrapper(value: unknown): value is Wrapper {
  return typeof value === "string" && Object.hasOwn(WRAPPERS, value);
}

// Cobalt is what the stylesheet already says, so it adds nothing. The `html` prefix wins over the base styles that come later.
// On the dark body only regions with white on them take the colour; rings, focus borders and outlines stay Print White.
export function wrapperCss(wrapper: Wrapper): string {
  if (wrapper === "cobalt") return "";
  const { fill, deep } = WRAPPERS[wrapper];
  return `html:root { --wrapper-cobalt: ${fill}; --wrapper-cobalt-deep: ${deep}; }
@media (prefers-color-scheme: dark) {
html input:focus, html dialog.sheet input:focus, html #gb-sheet textarea:focus, html textarea:focus { border-color: var(--print-white); }
html input[role="switch"]:focus-visible { outline-color: var(--print-white); }
html button.secondary, html button.copy, html button.share { border-color: var(--print-white); }
html dialog.sheet input[type="radio"] { accent-color: var(--print-white); }
}`;
}

export function wrapperStyle(wrapper: Wrapper): string {
  const css = wrapperCss(wrapper);
  return css ? `<style>${css}</style>` : "";
}

export function themeColor(wrapper: Wrapper): string | null {
  return wrapper === "cobalt" ? null : WRAPPERS[wrapper].fill;
}

// Everything a guest-facing page needs in <head> for this event: install links, theme colour and the wrapper styles.
export function guestHead(event: EventRow): string {
  const wrapper = parseWrapper(event.wrapper);
  const preview = previewTags(event.name, `Add your photos to ${event.name}`);
  return installHead(`/e/${event.share_token}/manifest.webmanifest`, themeColor(wrapper)) + preview + wrapperStyle(wrapper);
}

export const WRAPPER_CSS = `
#wrapper-row { display: flex; align-items: center; gap: 12px; margin: 0 0 8px; }
#wrapper-row > span:not(.swatch) { flex: 1; }
#wrapper-row button { width: auto; margin: 0; }
.swatch { flex: none; display: block; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--line); }
#wrapper-sheet form { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-sm); margin: 0; }
#wrapper-sheet button.pick { display: flex; flex-direction: column; align-items: center; gap: var(--space-xs); width: 100%; min-height: 48px; margin: 0; padding: var(--space-sm) 0; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--fg); font-weight: 600; font-size: 0.875rem; }
#wrapper-sheet button.pick .swatch { width: 48px; height: 48px; }
#wrapper-sheet button.pick[aria-pressed="true"] .swatch { outline: 3px solid var(--print-white); outline-offset: 2px; }
#wrapper-sheet button.pick:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
`;

function Swatch({ wrapper }: { wrapper: Wrapper }) {
  return <span class="swatch" style={`background: ${WRAPPERS[wrapper].fill}`} aria-hidden="true" />;
}

export function WrapperRow({ wrapper }: { wrapper: Wrapper }) {
  return (
    <div id="wrapper-row">
      <Swatch wrapper={wrapper} />
      <span>
        Colour: <strong id="wrapper-name">{WRAPPERS[wrapper].label}</strong>
      </span>
      <button type="button" class="secondary" id="wrapper-change">
        Change
      </button>
    </div>
  );
}

export function WrapperSheet({ eventId, wrapper }: { eventId: number; wrapper: Wrapper }) {
  return (
    <dialog id="wrapper-sheet" class="sheet" aria-labelledby="wrapper-title">
      <h2 id="wrapper-title">Colour</h2>
      <form method="post" action={`/host/events/${eventId}/wrapper`}>
        <input type="hidden" name="wrapper" value={wrapper} />
        {(Object.keys(WRAPPERS) as Wrapper[]).map((key) => (
          <button type="submit" class="secondary pick" data-wrapper={key} aria-pressed={key === wrapper ? "true" : "false"}>
            <Swatch wrapper={key} />
            {WRAPPERS[key].label}
          </button>
        ))}
      </form>
    </dialog>
  );
}

export async function setWrapper(request: Request, env: Env, id: string): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const owned = await env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND host_email = ?").bind(id, email).first();
  if (!owned) return notFound();
  const form = await request.formData().catch(() => null);
  const wrapper = form?.get("wrapper");
  if (!isWrapper(wrapper)) return badRequest("Choose one of the colours.");
  await env.DB.prepare("UPDATE events SET wrapper = ? WHERE id = ? AND host_email = ?").bind(wrapper, id, email).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${id}` } });
}

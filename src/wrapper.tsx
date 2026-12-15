import { SheetHeader, WRAPPERS, parseWrapper, type Wrapper } from "./core/layout";
import type { OwnedEvent } from "./core/host-session";
import type { EventRow } from "./core/event";
import { WRAPPER_FONT_PRELOAD } from "./fonts";
import { badRequest, installHead, previewTags, safeHtml, styleText, type SafeHtml } from "./core/html";

export const WRAPPER_PATH_PATTERN = /^\/host\/events\/(\d+)\/wrapper$/;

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

export function wrapperStyle(wrapper: Wrapper): SafeHtml {
  const css = wrapperCss(wrapper);
  return css ? safeHtml`<style>${styleText(css)}</style>` : safeHtml``;
}

export function themeColor(wrapper: Wrapper): string | null {
  return wrapper === "cobalt" ? null : WRAPPERS[wrapper].fill;
}

// Everything a guest-facing page needs in <head> for this event: install links, theme colour and the wrapper styles.
export const NOINDEX_TAG = safeHtml`<meta name="robots" content="noindex, nofollow">`;

export function guestHead(event: EventRow): SafeHtml {
  const wrapper = parseWrapper(event.wrapper);
  const preview = previewTags(event.name, `Add your photos to ${event.name}`);
  const install = installHead(`/e/${event.share_token}/manifest.webmanifest`, themeColor(wrapper));
  return safeHtml`${NOINDEX_TAG}${install}${preview}${WRAPPER_FONT_PRELOAD}${wrapperStyle(wrapper)}`;
}

export const WRAPPER_CSS = `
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

export function WrapperSheet({ eventId, wrapper }: { eventId: number; wrapper: Wrapper }) {
  return (
    <dialog id="wrapper-sheet" class="sheet" aria-labelledby="wrapper-title">
      <SheetHeader>
        <h2 id="wrapper-title">Colour</h2>
      </SheetHeader>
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

export async function setWrapper(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const wrapper = form?.get("wrapper");
  if (!isWrapper(wrapper)) return badRequest("Choose one of the colours.");
  await env.DB.prepare("UPDATE events SET wrapper = ? WHERE id = ?").bind(wrapper, event.id).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}

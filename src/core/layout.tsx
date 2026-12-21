import type { Child } from "hono/jsx";
import { DOCTYPE, ALBERT_FONT_PRELOAD, HOST_PAGE_TRANSITION, iconLinks, VIEWPORT_META, contentSecurityPolicy, installHead, previewTags, raw, safeHtml, styleText, homeLink, type CompanyPreview, type SafeHtml } from "./html";
import type { EventRow } from "./event";
import { themeBarColours, themeCss, themeCssFile, themeFileUrl, themeIconUrl, type SiteTheme } from "./theme";
import { themeFontUrl } from "./theme-fonts";
import { originFor } from "./site";
import { escapeHtml } from "./safe-html";
import { stylesheetUrl } from "../pages/stylesheet";
import { CLOSE_ICON } from "../icons";

export type Wrapper = "cobalt" | "forest" | "plum" | "rose" | "terracotta" | "ink";

// `fill` is the band and primary buttons; `deep` is the band's bottom edge.
export const WRAPPERS: Record<Wrapper, { label: string; fill: string; deep: string }> = {
  cobalt: { label: "Cobalt", fill: "#1f4fd8", deep: "#163a9e" },
  forest: { label: "Forest", fill: "#1f6b4a", deep: "#14503a" },
  plum: { label: "Plum", fill: "#6d2f7a", deep: "#4f1f59" },
  rose: { label: "Rose", fill: "#c2335f", deep: "#8f2347" },
  terracotta: { label: "Terracotta", fill: "#b4532a", deep: "#8a3d1d" },
  ink: { label: "Ink", fill: "#2b2f38", deep: "#14161b" },
};

export function isWrapper(value: unknown): value is Wrapper {
  return typeof value === "string" && Object.hasOwn(WRAPPERS, value);
}

export function parseWrapper(value: unknown): Wrapper {
  return isWrapper(value) ? value : "cobalt";
}

// Cobalt is what the stylesheet already says, so it adds nothing. The `html` prefix wins over the base styles that come later.
// On the dark body only regions with white on them take the colour; rings, focus borders and outlines stay Print White.
function wrapperCss(wrapper: Wrapper): string {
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

function wrapperStyle(wrapper: Wrapper): SafeHtml {
  const css = wrapperCss(wrapper);
  return css ? safeHtml`<style>${styleText(css)}</style>` : safeHtml``;
}

export function themeColor(wrapper: Wrapper): string | null {
  return wrapper === "cobalt" ? null : WRAPPERS[wrapper].fill;
}

export const NOINDEX_TAG = safeHtml`<meta name="robots" content="noindex, nofollow">`;

// The theme as a file is kept for a year, but its route sits behind the event's password and invite gates. Screens
// a guest sees before getting in carry it inline instead; it holds only colours and corners.
export type ThemeDelivery = "linked" | "inline";

export function themeStyle(siteTheme: SiteTheme): SafeHtml {
  return safeHtml`<style>${styleText(themeCss(siteTheme))}</style>`;
}

function themeLook(event: EventRow, siteTheme: SiteTheme, delivery: ThemeDelivery): SafeHtml {
  if (delivery === "inline") return themeStyle(siteTheme);
  return safeHtml`<link rel="stylesheet" href="${escapeHtml(themeFileUrl(event.share_token, themeCssFile(siteTheme)))}">`;
}

// The body text's font, fetched before the stylesheet asks for it: the company's, or ours.
export function bodyFontPreload(siteTheme: SiteTheme | null): SafeHtml {
  const bodyFont = siteTheme?.theme.bodyFont;
  if (!bodyFont) return ALBERT_FONT_PRELOAD;
  const type = bodyFont.endsWith(".woff2") ? "font/woff2" : "font/woff";
  return safeHtml`<link rel="preload" href="${escapeHtml(themeFontUrl(siteTheme.siteId, bodyFont))}" as="font" type="${escapeHtml(type)}" crossorigin>`;
}

// Everything a guest-facing page needs in <head> for this event: install links, theme colour and the wrapper styles,
// or the company's theme in their place. A company event never shows its own band colour, and its theme never our name.
export function guestHead(event: EventRow, siteTheme: SiteTheme | null = null, delivery: ThemeDelivery = "linked"): SafeHtml {
  const manifest = `/e/${event.share_token}/manifest.webmanifest`;
  const description = `Add your photos to ${event.name}`;
  if (siteTheme) {
    const { theme } = siteTheme;
    const preview = previewTags(event.name, description, companyPreview(event, siteTheme));
    return safeHtml`${NOINDEX_TAG}${installHead(manifest, themeBarColours(theme))}${preview}${bodyFontPreload(siteTheme)}${themeLook(event, siteTheme, delivery)}`;
  }
  const wrapper = event.site_id === null ? parseWrapper(event.wrapper) : "cobalt";
  const install = installHead(manifest, themeColor(wrapper));
  return safeHtml`${NOINDEX_TAG}${install}${previewTags(event.name, description)}${ALBERT_FONT_PRELOAD}${wrapperStyle(wrapper)}`;
}

export function guestTitle(event: EventRow, siteTheme: SiteTheme | null): string {
  return siteTheme ? `${event.name} · ${siteTheme.theme.appName}` : event.name;
}

// A paid company event's link preview: its app's name and its own image on its own address. The image sits outside
// the event link, since a chat app fetching a link's preview has no password or invite.
export function companyPreview(event: Pick<EventRow, "site_origin">, siteTheme: SiteTheme): CompanyPreview {
  const { siteId, theme } = siteTheme;
  const image = theme.preview ? `/site-previews/${siteId}/${theme.preview}` : null;
  return { appName: theme.appName, origin: originFor(event), image };
}

// The company's icon on a page that wears its theme, or null for ours.
export function guestIcon(siteTheme: SiteTheme | null): string | null {
  return siteTheme ? themeIconUrl(siteTheme.siteId, siteTheme.theme) : null;
}

// `icon` is a company's icon in place of ours.
type LayoutProps = { title: string; head?: Child; css?: string; bodyClass: string; icon?: string | null; children?: Child };

// `css` is a page's own rules; it comes after the shared styles so it wins the cascade.
export function Layout({ title, head, css, bodyClass, icon = null, children }: LayoutProps) {
  const isHostPage = bodyClass.split(" ").includes("host");
  return (
    <>
      {raw(DOCTYPE)}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          {raw(VIEWPORT_META)}
          <meta name="referrer" content="no-referrer" />
          <title>{title}</title>
          {raw(iconLinks(icon))}
          {head}
          {isHostPage ? raw(HOST_PAGE_TRANSITION) : null}
          <link rel="stylesheet" href={stylesheetUrl()} />
          {css ? <style>{raw(styleText(css))}</style> : null}
        </head>
        <body class={bodyClass}>{children}</body>
      </html>
    </>
  );
}

const ENTITIES: Record<string, string> = { "&amp;": "&#38;", "&lt;": "&#60;", "&gt;": "&#62;", "&quot;": "&#34;", "&#39;": "'" };

// Hono writes `&lt;`, `hidden=""` and `<img />`; the pages have always used the numeric and short forms, and tests rely on them.
function pageSyntax(markup: string): string {
  return markup
    .replace(/&(amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/ (hidden|checked|required|download|disabled|multiple|autofocus)=""/g, " $1")
    .replace(/<(meta|link|input|img|br)( [^>]*?)? ?\/>/g, "<$1$2>");
}

export function SheetHeader({ children }: { children: Child }) {
  return (
    <div class="sheet-header">
      {children}
      <button type="button" class="sheet-close cancel" aria-label="Close">
        {raw(CLOSE_ICON)}
      </button>
    </div>
  );
}

export async function renderPage(page: Child, status = 200): Promise<Response> {
  const body = await (<>{page}</>).toString();
  return new Response(pageSyntax(body), { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

const BODY_MARKER = safeHtml`<!--page-body-->`;

// `connectOrigin` is another origin the page's scripts may send requests to.
// Sends everything up to the body at once so the browser can fetch styles and scripts while `body` is still being built.
export async function streamPage(layout: (children: Child) => { toString(): string | Promise<string> }, body: Promise<Child>, connectOrigin = ""): Promise<Response> {
  const shell = pageSyntax(await layout(raw(BODY_MARKER)).toString());
  const [before, after] = shell.split(BODY_MARKER) as [string, string];
  const encoder = new TextEncoder();
  const rest = body.then(async (children) => encoder.encode(pageSyntax(await (<>{children}</>).toString()) + after));
  rest.catch(() => {});
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(before));
    },
    async pull(controller) {
      try {
        controller.enqueue(await rest);
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
  const policy = await contentSecurityPolicy(shell, true, connectOrigin);
  return new Response(stream, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": policy } });
}

export function renderAuthPage(title: string, heading: string, lead: string, content: SafeHtml, status = 200): Promise<Response> {
  return renderPage(
    <Layout title={title} bodyClass="auth">
      <p class="wordmark">Photos</p>
      <h1>{heading}</h1>
      <p>{lead}</p>
      {raw(content)}
    </Layout>,
    status,
  );
}

export function renderHostAuthPage(title: string, lead: string, content: SafeHtml, status = 200): Promise<Response> {
  return renderPage(
    <Layout title={title} bodyClass="host auth">
      <header class="appbar">
        <h1>{title}</h1>
        {raw(homeLink())}
      </header>
      <main>
        <p>{lead}</p>
        {raw(content)}
      </main>
    </Layout>,
    status,
  );
}

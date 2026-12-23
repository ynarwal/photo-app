import type { Child } from "hono/jsx";
import { DOCTYPE, ALBERT_FONT_PRELOAD, HOST_PAGE_TRANSITION, iconLinks, VIEWPORT_META, contentSecurityPolicy, installHead, previewTags, raw, safeHtml, styleText, homeLink, type CompanyPreview, type SafeHtml } from "./html";
import type { EventRow } from "./event";
import type { CompanySite } from "./queries";
import { themeFileUrl, themeIconUrl, type SiteTheme } from "./theme";
import { themeBarColours, themeCss, themeCssFile } from "./theme-css";
import { originFor } from "./site";
import { escapeHtml } from "./safe-html";
import { stylesheetUrl } from "../pages/stylesheet";
import { CLOSE_ICON } from "../icons";

// The line across the top of an event's screens and paper. The shared stylesheet has it as `--wrapper-cobalt`.
export const EVENT_COLOUR = "#1f4fd8";

export const NOINDEX_TAG = safeHtml`<meta name="robots" content="noindex, nofollow">`;

// The theme as a file is kept for a year, but its route sits behind the event's password and invite gates. Screens
// a guest sees before getting in carry it inline instead; it holds only colours and corners.
export type ThemeDelivery = "linked" | "inline";

export function themeStyle({ siteId, theme }: SiteTheme): SafeHtml {
  return safeHtml`<style>${styleText(themeCss(theme, siteId))}</style>`;
}

function themeLook(event: EventRow, siteTheme: SiteTheme, delivery: ThemeDelivery): SafeHtml {
  if (delivery === "inline") return themeStyle(siteTheme);
  const { siteId, theme } = siteTheme;
  return safeHtml`<link rel="stylesheet" href="${escapeHtml(themeFileUrl(event.share_token, themeCssFile(theme, siteId)))}">`;
}

// Everything a guest-facing page needs in <head> for this event: install links, and a company's theme, which never shows our name.
export function guestHead(event: EventRow, siteTheme: SiteTheme | null = null, delivery: ThemeDelivery = "linked"): SafeHtml {
  const manifest = `/e/${event.share_token}/manifest.webmanifest`;
  const description = `Add your photos to ${event.name}`;
  if (siteTheme) {
    const { theme } = siteTheme;
    const preview = previewTags(event.name, description, companyPreview(event, siteTheme));
    return safeHtml`${NOINDEX_TAG}${installHead(manifest, themeBarColours(theme))}${preview}${ALBERT_FONT_PRELOAD}${themeLook(event, siteTheme, delivery)}`;
  }
  return safeHtml`${NOINDEX_TAG}${installHead(manifest)}${previewTags(event.name, description)}${ALBERT_FONT_PRELOAD}`;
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

// On a company's address the page wears its theme and names its app where ours would be.
export function renderAuthPage(title: string, heading: string, lead: string, content: SafeHtml, company: CompanySite | null = null, status = 200): Promise<Response> {
  const theme = company?.theme;
  const appName = company ? (theme?.appName ?? company.name) : "Photos";
  return renderPage(
    <Layout title={title} head={company && theme ? raw(themeStyle({ siteId: company.id, theme })) : undefined} bodyClass="auth">
      <p class="wordmark">{appName}</p>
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

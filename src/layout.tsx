import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import { contentSecurityPolicy } from "./html";
import { STYLESHEET_URL } from "./pages/styles";

type LayoutProps = { title: string; head?: Child; css?: string; bodyClass: string; children?: Child };

// `css` is a page's own rules; it comes after the shared styles so it wins the cascade.
export function Layout({ title, head, css, bodyClass, children }: LayoutProps) {
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="referrer" content="no-referrer" />
          <title>{title}</title>
          {head}
          <link rel="stylesheet" href={STYLESHEET_URL} />
          {css ? <style>{raw(css)}</style> : null}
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
        ×
      </button>
    </div>
  );
}

export async function renderPage(page: Child, status = 200): Promise<Response> {
  const body = await (<>{page}</>).toString();
  return new Response(pageSyntax(body), { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

const BODY_MARKER = "<!--page-body-->";

// Sends everything up to the body at once so the browser can fetch styles and scripts while `body` is still being built.
export async function streamPage(layout: (children: Child) => { toString(): string | Promise<string> }, body: Promise<Child>): Promise<Response> {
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
  const policy = await contentSecurityPolicy(shell, true);
  return new Response(stream, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": policy } });
}

// `lead` and `content` are trusted markup, as the callers have always passed.
export function renderAuthPage(title: string, heading: string, lead: string, content: string, status = 200): Promise<Response> {
  return renderPage(
    <Layout title={title} bodyClass="auth">
      <p class="wordmark">Photos</p>
      <h1>{heading}</h1>
      <p>{raw(lead)}</p>
      {raw(content)}
    </Layout>,
    status,
  );
}

export function renderHostAuthPage(title: string, lead: string, content: string, status = 200): Promise<Response> {
  return renderPage(
    <Layout title={title} bodyClass="host auth">
      <header class="appbar">
        <h1>{title}</h1>
      </header>
      <main>
        <p>{raw(lead)}</p>
        {raw(content)}
      </main>
    </Layout>,
    status,
  );
}

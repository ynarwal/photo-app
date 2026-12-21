declare const SAFE_HTML: unique symbol;
// Markup the app wrote itself, with any event or guest text escaped. Only this reaches `raw`.
export type SafeHtml = string & { readonly [SAFE_HTML]: true };

// The literal parts are the app's own markup. Each value must be SafeHtml already, so text goes through escapeHtml first.
export function safeHtml(strings: TemplateStringsArray, ...values: SafeHtml[]): SafeHtml {
  let markup = strings[0] ?? "";
  values.forEach((value, i) => {
    markup += value + (strings[i + 1] ?? "");
  });
  return markup as SafeHtml;
}

export const VIEWPORT_META = safeHtml`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`;

export const ICON_LINKS = safeHtml`<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-180.png">`;

// A company's own icon in place of ours, or ours when it has none.
export function iconLinks(companyIcon: string | null): SafeHtml {
  if (!companyIcon) return ICON_LINKS;
  const href = escapeHtml(companyIcon);
  return safeHtml`<link rel="icon" href="${href}" type="image/png"><link rel="apple-touch-icon" href="${href}">`;
}

export function escapeHtml(text: string): SafeHtml {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) as SafeHtml;
}

export const APP_NAME = "everyone.camera";

export function wordmark(name = APP_NAME): SafeHtml {
  return safeHtml`<span class="wordmark">${siteName(name)}</span>`;
}

export function homeLink(name = APP_NAME): SafeHtml {
  return safeHtml`<a class="wordmark" href="/">${siteName(name)}</a>`;
}

function siteName(name: string): SafeHtml {
  const dot = safeHtml`<span class="wm-dot">.</span>`;
  return name.toLowerCase().split(".").map(escapeHtml).reduce((joined, part) => safeHtml`${joined}${dot}${part}`);
}

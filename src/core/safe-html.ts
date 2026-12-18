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

export function escapeHtml(text: string): SafeHtml {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) as SafeHtml;
}

// The site's name is its own host name, with each dot in Safelight.
export function wordmark(hostname = new URL(SITE_ORIGIN).hostname): SafeHtml {
  return safeHtml`<span class="wordmark">${siteName(hostname)}</span>`;
}

export function homeLink(hostname = new URL(SITE_ORIGIN).hostname): SafeHtml {
  return safeHtml`<a class="wordmark" href="/">${siteName(hostname)}</a>`;
}

function siteName(hostname: string): SafeHtml {
  const dot = safeHtml`<span class="wm-dot">.</span>`;
  return hostname.toLowerCase().split(".").map(escapeHtml).reduce((joined, part) => safeHtml`${joined}${dot}${part}`);
}

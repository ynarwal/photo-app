// Anyone with a cookie has used this address before. Their sign-in, their own photos and their unsent uploads are
// stored under it, so they stay. Scripts, uploads and Stripe's webhook don't ask for HTML, so they are never redirected.
export function siteAddressFor(request: Request): string | null {
  const url = new URL(request.url);
  const isOnRedirectDomain = url.hostname === REDIRECT_DOMAIN;
  const isPageVisit = request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
  const isReturning = request.headers.has("cookie");
  if (!isOnRedirectDomain || !isPageVisit || isReturning) return null;
  return `${SITE_ORIGIN}${url.pathname}${url.search}`;
}

function isLocal(hostname: string): boolean {
  const isLocalName = hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".test");
  const isIpAddress = /^[\d.]+$/.test(hostname) || hostname.startsWith("[");
  return isLocalName || isIpAddress;
}

// A typed address often opens over plain HTTP, where anyone on the venue's wifi can read the event link and password.
export function httpsAddressFor(request: Request): string | null {
  const url = new URL(request.url);
  const isPageOrFile = request.method === "GET" || request.method === "HEAD";
  if (url.protocol !== "http:" || !isPageOrFile || isLocal(url.hostname)) return null;
  url.protocol = "https:";
  return url.href;
}

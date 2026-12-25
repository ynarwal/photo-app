// The page at this address as the server sends it now, or null when it can't be had: offline, an error, or a redirect to sign in.
export async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
    const isThisPage = res.ok && !res.redirected;
    return isThisPage ? await res.text() : null;
  } catch {
    return null;
  }
}

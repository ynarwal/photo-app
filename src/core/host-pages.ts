export const HOST_PAGES = ["share", "guest-page", "settings", "stats"] as const;
export type HostPage = (typeof HOST_PAGES)[number];

export function parseHostPage(name: string | null | undefined): HostPage {
  return HOST_PAGES.find((page) => page === name) ?? "share";
}

export function hostPagePath(eventId: number | string, page: HostPage): string {
  return page === "share" ? `/host/events/${eventId}` : `/host/events/${eventId}/${page}`;
}

// A save names the page it was made from in `?from=`, so the host lands back on it.
export function backToHostPage(request: Request, eventId: number): Response {
  const from = parseHostPage(new URL(request.url).searchParams.get("from"));
  return new Response(null, { status: 303, headers: { location: hostPagePath(eventId, from) } });
}

export const HOST_PAGES = ["share", "guest-page", "settings", "stats"] as const;
export type HostPage = (typeof HOST_PAGES)[number];

export function parseHostPage(name: string | null | undefined): HostPage {
  return HOST_PAGES.find((page) => page === name) ?? "share";
}

// Where a save was made: one of the host event's pages, or Edit event on the event page.
export type SavedFrom = HostPage | "edit";

export function hostPagePath(eventId: number | string, page: SavedFrom): string {
  return page === "share" ? `/host/events/${eventId}` : `/host/events/${eventId}/${page}`;
}

// A save names the page it was made from in `?from=`, so the host lands back on it.
export function backToHostPage(request: Request, eventId: number): Response {
  const name = new URL(request.url).searchParams.get("from");
  const from = name === "edit" ? name : parseHostPage(name);
  return new Response(null, { status: 303, headers: { location: hostPagePath(eventId, from) } });
}

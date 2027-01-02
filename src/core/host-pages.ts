export const HOST_PAGES = ["share", "guest-page", "settings", "stats"] as const;
export type HostPage = (typeof HOST_PAGES)[number];

export function parseHostPage(name: string | null | undefined): HostPage {
  return HOST_PAGES.find((page) => page === name) ?? "share";
}

export type SavedFrom = HostPage | "edit";

export function hostPagePath(eventId: number | string, page: SavedFrom): string {
  return page === "share" ? `/host/events/${eventId}` : `/host/events/${eventId}/${page}`;
}

// The host types the event's name before deleting it, and the server checks it too.
export const CONFIRM_NAME_FIELD = "confirm_name";

export function isNameTyped(typed: string, name: string): boolean {
  return typed.trim().toLowerCase() === name.trim().toLowerCase();
}

// These saves load the page again, which then says what was saved.
export const RELOADING_SAVES = ["details", "extend", "revoke"] as const;
export type ReloadingSave = (typeof RELOADING_SAVES)[number];
export const SAVED_COOKIE = "host_saved";

// A save names the page it was made from in `?from=`, so the host lands back on it.
export function backToHostPage(request: Request, eventId: number, save?: ReloadingSave): Response {
  const name = new URL(request.url).searchParams.get("from");
  const from = name === "edit" ? name : parseHostPage(name);
  const headers = new Headers({ location: hostPagePath(eventId, from) });
  // Edit event sends the same forms without leaving its page, and says for itself what was saved.
  const saysOnNextPage = save !== undefined && from !== "edit";
  if (saysOnNextPage) headers.set("set-cookie", `${SAVED_COOKIE}=${save}; Path=${hostPagePath(eventId, "share")}; Max-Age=60; Secure; SameSite=Lax`);
  return new Response(null, { status: 303, headers });
}

// A save with more to say than "Saved" puts its words in the address it lands on, for the page's script to show.
export const SAID_PARAM = "said";

export function backToHostPageSaying(request: Request, eventId: number, words: string, save?: ReloadingSave): Response {
  const response = backToHostPage(request, eventId, save);
  const location = `${response.headers.get("location")}?${new URLSearchParams({ [SAID_PARAM]: words })}`;
  response.headers.set("location", location);
  return response;
}

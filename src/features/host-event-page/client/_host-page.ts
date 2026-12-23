import { HOST_PAGES, parseHostPage, type HostPage, type SavedFrom } from "../../../core/host-pages";

// `/host/events/7/settings` is Settings; the event's own address, and `/upgrade` on it, are Share.
export function pageAt(pathname: string): HostPage {
  return parseHostPage(pathname.split("/")[4]);
}

// The page used to be one long scroll with these sections as hash links.
export function pageForOldHash(hash: string): HostPage | null {
  const page = HOST_PAGES.find((name) => `#${name}` === hash);
  return page === undefined || page === "share" ? null : page;
}

export function actionFrom(action: string, page: SavedFrom): string {
  const url = new URL(action);
  const isHostEventSave = /^\/host\/events\/\d+\//.test(url.pathname);
  if (!isHostEventSave || page === "share") return action;
  url.searchParams.set("from", page);
  return url.href;
}

const FORMS_THAT_LEAVE = ["extend", "revoke", "details", "delete-event"];

export function leavesPage(formClasses: Iterable<string>): boolean {
  return [...formClasses].some((name) => FORMS_THAT_LEAVE.includes(name));
}

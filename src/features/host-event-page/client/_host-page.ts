import { EXTENSION_DAYS } from "../../../core/kept-days";
import { HOST_PAGES, parseHostPage, RELOADING_SAVES, SAID_PARAM, SAVED_COOKIE,type HostPage, type ReloadingSave, type SavedFrom } from "../../../core/host-pages";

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

const FORMS_THAT_LEAVE: string[] = [...RELOADING_SAVES, "delete-event"];

export function leavesPage(formClasses: Iterable<string>): boolean {
  return [...formClasses].some((name) => FORMS_THAT_LEAVE.includes(name));
}

export function reloadsAfterSave(formClasses: Iterable<string>): boolean {
  const reloading: readonly string[] = RELOADING_SAVES;
  return [...formClasses].some((name) => reloading.includes(name));
}

export const SAVED_MESSAGES: Record<ReloadingSave, string> = {
  details: "Name and date saved.",
  extend: `Extended by ${EXTENSION_DAYS} days.`,
  revoke: "The old link has stopped working. Share the new one with your guests.",
};

export function saveBeforeReload(cookies: string): ReloadingSave | null {
  return RELOADING_SAVES.find((save) => cookies.split("; ").includes(`${SAVED_COOKIE}=${save}`)) ?? null;
}

// A save with more to say, such as a new expiry date, puts its words in the address the page loads at.
export function savedMessage(save: ReloadingSave, search: string): string {
  return new URLSearchParams(search).get(SAID_PARAM) || SAVED_MESSAGES[save];
}

export function addressSaying(pathname: string, words: string): string {
  return `${pathname}?${new URLSearchParams({ [SAID_PARAM]: words })}`;
}

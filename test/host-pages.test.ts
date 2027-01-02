import { expect, it } from "vitest";
import { backToHostPage, hostPagePath, parseHostPage } from "../src/core/host-pages";
import { actionFrom, addressSaying, leavesPage, pageAt, pageForOldHash, reloadsAfterSave, saveBeforeReload, savedMessage, SAVED_MESSAGES } from "../src/features/host-event-page/client/_host-page";

it("reads a page name, falling back to Share", () => {
  expect(parseHostPage("guest-page")).toBe("guest-page");
  expect(parseHostPage("settings")).toBe("settings");
  expect(parseHostPage("stats")).toBe("stats");
  expect(parseHostPage("share")).toBe("share");
  expect(parseHostPage(null)).toBe("share");
  expect(parseHostPage(undefined)).toBe("share");
  expect(parseHostPage("Settings")).toBe("share");
  expect(parseHostPage("danger")).toBe("share");
});

it("puts Share at the event's address and each other page under it", () => {
  expect(hostPagePath(7, "share")).toBe("/host/events/7");
  expect(hostPagePath(7, "guest-page")).toBe("/host/events/7/guest-page");
  expect(hostPagePath("7", "settings")).toBe("/host/events/7/settings");
  expect(hostPagePath(7, "stats")).toBe("/host/events/7/stats");
});

it("sends a save back to the page it came from", () => {
  const back = (url: string) => backToHostPage(new Request(url, { method: "POST" }), 7);
  expect(back("https://x.test/host/events/7/details?from=settings").headers.get("location")).toBe("/host/events/7/settings");
  expect(back("https://x.test/host/events/7/welcome?from=guest-page").headers.get("location")).toBe("/host/events/7/guest-page");
  expect(back("https://x.test/host/events/7/details").headers.get("location")).toBe("/host/events/7");
  expect(back("https://x.test/host/events/7/details?from=https://evil.test").headers.get("location")).toBe("/host/events/7");
  expect(back("https://x.test/host/events/7/details?from=edit").headers.get("location")).toBe("/host/events/7/edit");
  expect(back("https://x.test/host/events/7/details").status).toBe(303);
});

it("names the page in a host event save's address, except from Share", () => {
  expect(actionFrom("https://x.test/host/events/7/approval", "settings")).toBe("https://x.test/host/events/7/approval?from=settings");
  expect(actionFrom("https://x.test/host/events/7/review/all/approve?x=1", "stats")).toBe("https://x.test/host/events/7/review/all/approve?x=1&from=stats");
  expect(actionFrom("https://x.test/host/events/7/approval?from=share", "guest-page")).toBe("https://x.test/host/events/7/approval?from=guest-page");
  expect(actionFrom("https://x.test/host/events/7/approval", "share")).toBe("https://x.test/host/events/7/approval");
  expect(actionFrom("https://x.test/host/events/7/approval", "edit")).toBe("https://x.test/host/events/7/approval?from=edit");
  expect(actionFrom("https://x.test/host/new", "settings")).toBe("https://x.test/host/new");
  expect(actionFrom("https://x.test/e/abc/digest", "settings")).toBe("https://x.test/e/abc/digest");
});

it("moves an old hash link on Share to its own page", () => {
  expect(pageForOldHash("#guest-page")).toBe("guest-page");
  expect(pageForOldHash("#settings")).toBe("settings");
  expect(pageForOldHash("#stats")).toBe("stats");
  expect(pageForOldHash("#share")).toBeNull();
  expect(pageForOldHash("")).toBeNull();
  expect(pageForOldHash("#challenges")).toBeNull();
});

it("knows which page an address is", () => {
  expect(pageAt("/host/events/7")).toBe("share");
  expect(pageAt("/host/events/7/upgrade")).toBe("share");
  expect(pageAt("/host/events/7/guest-page")).toBe("guest-page");
  expect(pageAt("/host/events/7/settings")).toBe("settings");
  expect(pageAt("/host/events/7/stats")).toBe("stats");
});

it("remembers a save that reloads the page, for every page of the event, unless Edit event sent it", () => {
  const cookieFor = (url: string) => backToHostPage(new Request(url, { method: "POST" }), 7, "revoke").headers.get("set-cookie");
  const expected = "host_saved=revoke; Path=/host/events/7; Max-Age=60; Secure; SameSite=Lax";
  expect(cookieFor("https://x.test/host/events/7/revoke")).toBe(expected);
  expect(cookieFor("https://x.test/host/events/7/revoke?from=settings")).toBe(expected);
  expect(cookieFor("https://x.test/host/events/7/revoke?from=edit")).toBeNull();
  expect(backToHostPage(new Request("https://x.test/host/events/7/likes", { method: "POST" }), 7).headers.get("set-cookie")).toBeNull();
});

it("reads which save came before the reload", () => {
  expect(saveBeforeReload("guest_name=Jo; host_saved=details; event_created=1")).toBe("details");
  expect(saveBeforeReload("host_saved=extend")).toBe("extend");
  expect(saveBeforeReload("host_saved=likes; xhost_saved=revoke")).toBeNull();
  expect(saveBeforeReload("")).toBeNull();
});

it("says what the save put in the address after the reload, or the usual words", () => {
  const address = addressSaying("/host/events/7/settings", "Saved. Photos are now kept until Tue 14 Sep.");
  expect(address).toBe("/host/events/7/settings?said=Saved.+Photos+are+now+kept+until+Tue+14+Sep.");
  expect(savedMessage("details", new URL(address, "https://x.test").search)).toBe("Saved. Photos are now kept until Tue 14 Sep.");
  expect(savedMessage("details", "")).toBe("Name and date saved.");
  expect(savedMessage("details", "?said=")).toBe("Name and date saved.");
});

it("says how many days extending added", () => {
  expect(SAVED_MESSAGES.extend).toBe("Extended by 30 days.");
});

it("leaves the page for the name, extending, revoking and deleting only", () => {
  for (const name of ["details", "extend", "revoke", "delete-event"]) expect(leavesPage([name]), name).toBe(true);
  expect(leavesPage(["invite-add", "protect"])).toBe(false);
});

it("sends the name, extending and revoking itself, so a refusal is said on the page, and leaves deleting to the browser", () => {
  for (const name of ["details", "extend", "revoke"]) expect(reloadsAfterSave([name]), name).toBe(true);
  expect(reloadsAfterSave(["delete-event"])).toBe(false);
  expect(reloadsAfterSave(["protect"])).toBe(false);
});

import { hasPaidFeatures } from "../../core/event";
import type { OwnedEvent } from "../../core/host-session";
import { upgradeOffers } from "../plans";
import { needsPaidPlan, problem, usesCompanyTheme, type Planned } from "./tools";

// What the host has to do themselves, in a sheet or page that already exists.
export const SCREENS = ["password", "cover_photo", "logo", "upgrade", "extend", "new_link", "qr_code", "slideshow", "invite_messages", "print_kit", "guest_preview"] as const;
type Screen = (typeof SCREENS)[number];

export function screenStep(event: OwnedEvent, screen: Screen): Planned {
  const sheet = (label: string, sheetId: string): Planned => ({ steps: [{ kind: "sheet", label, sheetId }] });
  const page = (label: string, path: string): Planned => ({ steps: [{ kind: "page", label, path }] });
  const isPaid = hasPaidFeatures(event.plan);
  switch (screen) {
    case "password":
      return isPaid ? sheet("Set the password", "join-sheet") : needsPaidPlan("Set the password");
    case "cover_photo":
      return sheet("Choose the cover photo", "welcome-sheet");
    case "logo":
      if (event.site_id !== null) return usesCompanyTheme();
      return isPaid ? sheet("Add your logo", "logo-sheet") : needsPaidPlan("Add your logo");
    case "upgrade":
      return upgradeOffers(event.plan).length > 0 ? sheet("See the plans", "upgrade-sheet") : problem("There is no bigger plan for this event.");
    case "extend":
      return event.extended === 1 ? problem("This event has already been extended once, and that's the limit.") : sheet("Extend by 90 days", "extend-sheet");
    case "new_link":
      return sheet("Replace the event link", "revoke-sheet");
    case "qr_code":
      return sheet("Show the QR code", "qr-sheet");
    case "slideshow":
      return isPaid ? sheet("Open the slideshow", "slideshow-sheet") : needsPaidPlan("Open the slideshow");
    case "invite_messages":
      return sheet("See the ready-made messages", "messages-sheet");
    case "print_kit":
      return page("Open the print kit", `/host/events/${event.id}/cards`);
    case "guest_preview":
      return page("See it as a guest", `/e/${event.share_token}?preview=1`);
  }
}
